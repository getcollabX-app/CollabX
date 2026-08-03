import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

type Range = 'day' | 'week' | 'month' | 'year' | 'all'

function sinceFor(range: Range) {
  if (range === 'all') return null
  const days = range === 'day' ? 1 : range === 'week' ? 7 : range === 'month' ? 30 : 365
  return new Date(Date.now() - days * 86_400_000).toISOString()
}

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const rawRange = new URL(req.url).searchParams.get('range')
  const range: Range = ['day', 'week', 'month', 'year', 'all'].includes(rawRange ?? '') ? rawRange as Range : 'month'
  const since = sinceFor(range)
  const filter = (query: any) => since ? query.gte('created_at', since) : query

  const [users, bookings, purchases] = await Promise.all([
    filter(adminClient.from('profiles').select('id', { count: 'exact', head: true })),
    filter(adminClient.from('booking_requests').select('id', { count: 'exact', head: true })),
    filter(adminClient.from('purchases').select('id,user_id,type,amount_cents,quantity,status,created_at').eq('status', 'completed').order('created_at', { ascending: false }).limit(5000)),
  ])

  const firstError = users.error ?? bookings.error ?? purchases.error
  if (firstError) {
    console.error('[admin/overview]', firstError)
    return NextResponse.json({ error: 'Dashboard query failed' }, { status: 500 })
  }

  const rows = purchases.data ?? []
  const amount = (types: string[]) => rows.filter(row => types.includes(row.type)).reduce((sum, row) => sum + (row.amount_cents ?? 0), 0)
  const count = (types: string[]) => rows.filter(row => types.includes(row.type)).length
  const transactionVolumeCents = rows.reduce((sum, row) => sum + (row.amount_cents ?? 0), 0)

  return NextResponse.json({
    range,
    metrics: {
      newUsers: users.count ?? 0,
      bookings: bookings.count ?? 0,
      amountSpentCents: transactionVolumeCents,
      goldPurchases: count(['gold']),
      boostPurchases: count(['boosts', 'boost_credits']),
      grossIncomeCents: amount(['gold', 'boosts', 'boost_credits', 'superlikes', 'token_purchase', 'content_access']),
      transactionVolumeCents,
    },
    recentPurchases: rows.slice(0, 25),
  })
}

