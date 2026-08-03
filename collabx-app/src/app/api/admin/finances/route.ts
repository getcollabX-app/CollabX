import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

const TYPES = new Set(['all', 'gold', 'boosts', 'superlikes', 'token_purchase', 'booking', 'likes_access', 'content_access'])

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const params = new URL(req.url).searchParams
  const page = Math.max(0, Number(params.get('page')) || 0)
  const range = params.get('range') ?? '30d'
  const type = TYPES.has(params.get('type') ?? '') ? params.get('type')! : 'all'
  const search = (params.get('search') ?? '').trim().toLowerCase().slice(0, 80)
  const pageSize = 25
  const days = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : null
  const since = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null

  let purchasesQuery: any = adminClient.from('purchases')
    .select('id,user_id,type,reference_id,amount_cents,quantity,status,created_at,stripe_session_id')
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(5000)
  if (since) purchasesQuery = purchasesQuery.gte('created_at', since)
  if (type !== 'all') purchasesQuery = purchasesQuery.eq('type', type)

  const purchases = await purchasesQuery
  if (purchases.error) {
    console.error('[admin/finances]', purchases.error)
    return NextResponse.json({ error: 'Finance query failed' }, { status: 500 })
  }

  const rawRows = purchases.data ?? []
  const bookingRefs = rawRows.filter((row: any) => row.type === 'booking' && row.reference_id).map((row: any) => row.reference_id)
  const [requests, legacyBookings] = bookingRefs.length ? await Promise.all([
    adminClient.from('booking_requests').select('id,amount,creator_id').in('id', bookingRefs),
    adminClient.from('bookings').select('id,total_amount,counter_offer_fee,creator_id').in('id', bookingRefs),
  ]) : [{ data: [] }, { data: [] }]
  const bookingBase = new Map<string, { cents: number; creatorId?: string }>()
  for (const row of requests.data ?? []) bookingBase.set(row.id, { cents: Math.round(Number(row.amount ?? 0) * 100), creatorId: row.creator_id })
  for (const row of legacyBookings.data ?? []) bookingBase.set(row.id, { cents: Math.round(Number(row.counter_offer_fee ?? row.total_amount ?? 0) * 100), creatorId: row.creator_id })

  let rows = rawRows.map((row: any) => {
    const gross = row.amount_cents ?? 0
    const booking = row.type === 'booking' ? bookingBase.get(row.reference_id) : null
    return { ...row, creator_id: booking?.creatorId ?? null, gross_cents: gross, platform_cents: booking ? Math.max(0, gross - booking.cents) : gross }
  })

  const userIds = [...new Set(rows.flatMap((row: any) => [row.user_id, row.creator_id]).filter(Boolean))] as string[]
  const { data: profiles } = userIds.length
    ? await adminClient.from('profiles').select('id,display_name,avatar_url').in('id', userIds)
    : { data: [] }
  const profileMap = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]))
  rows = rows.map((row: any) => ({ ...row, user: profileMap.get(row.user_id) ?? null, creator: profileMap.get(row.creator_id) ?? null }))
  if (search) rows = rows.filter((row: any) => [row.user?.display_name, row.creator?.display_name, row.stripe_session_id].some(value => String(value ?? '').toLowerCase().includes(search)))

  const totalGrossCents = rows.reduce((sum: number, row: any) => sum + row.gross_cents, 0)
  const totalPlatformCents = rows.reduce((sum: number, row: any) => sum + row.platform_cents, 0)
  const start = page * pageSize
  return NextResponse.json({
    data: rows.slice(start, start + pageSize),
    hasMore: rows.length > start + pageSize,
    totals: { grossCents: totalGrossCents, platformCents: totalPlatformCents, transactions: rows.length },
  })
}
