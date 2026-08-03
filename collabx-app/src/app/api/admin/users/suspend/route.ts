import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const params = new URL(req.url).searchParams
  const page = Math.max(0, Number(params.get('page')) || 0)
  const type = params.get('type') ?? 'all'
  const status = params.get('status') ?? 'all'
  const search = (params.get('search') ?? '').trim().slice(0, 80)
  const pageSize = 20

  let query: any = adminClient.from('profiles').select('id,display_name,avatar_url,user_type,created_at,suspended').order('created_at', { ascending: false })
  if (type === 'creator') query = query.in('user_type', ['creator', 'verified_creator'])
  else if (['fan', 'studio'].includes(type)) query = query.eq('user_type', type)
  if (status === 'suspended') query = query.eq('suspended', true)
  else if (status === 'active') query = query.or('suspended.is.null,suspended.eq.false')
  if (search) query = query.ilike('display_name', `%${search.replace(/[%_,()]/g, '')}%`)
  const { data, error } = await query.range(page * pageSize, page * pageSize + pageSize)
  if (error) return NextResponse.json({ error: 'Users query failed' }, { status: 500 })

  const rows = data ?? []
  const ids = rows.map((row: any) => row.id)
  if (!ids.length) return NextResponse.json({ data: [], hasMore: false })
  const [decisions, reels, earnings] = await Promise.all([
    adminClient.from('profile_decisions').select('viewer_id').in('viewer_id', ids),
    adminClient.from('reels').select('creator_id').in('creator_id', ids),
    adminClient.from('token_transactions').select('to_user_id,amount').in('to_user_id', ids).in('type', ['purchase', 'gift']),
  ])
  const counts = (items: any[], key: string) => items.reduce((map, item) => map.set(item[key], (map.get(item[key]) ?? 0) + 1), new Map<string, number>())
  const swipeCounts = counts(decisions.data ?? [], 'viewer_id')
  const reelCounts = counts(reels.data ?? [], 'creator_id')
  const earned = (earnings.data ?? []).reduce((map, item) => map.set(item.to_user_id, (map.get(item.to_user_id) ?? 0) + (item.amount ?? 0)), new Map<string, number>())

  return NextResponse.json({
    data: rows.slice(0, pageSize).map((row: any) => ({ ...row, total_swipes: swipeCounts.get(row.id) ?? 0, reels_uploaded: reelCounts.get(row.id) ?? 0, tokens_earned: earned.get(row.id) ?? 0 })),
    hasMore: rows.length > pageSize,
  })
}

// POST /api/admin/users/suspend  body: { profile_id: string, suspended: boolean }
export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json()
  const { profile_id, suspended } = body
  if (!profile_id || typeof suspended !== 'boolean') {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  const { error } = await adminClient
    .from('profiles')
    .update({ suspended } as any)
    .eq('id', profile_id)

  if (error) {
    console.error('[admin/users/suspend]', error)
    return NextResponse.json({ error: 'Update failed' }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
