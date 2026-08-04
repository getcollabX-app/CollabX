import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

// GET /api/admin/balances?page=&search=
export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const params = new URL(req.url).searchParams
  const page = Math.max(0, Number(params.get('page')) || 0)
  const search = (params.get('search') ?? '').trim().slice(0, 80)
  const pageSize = 20

  let query: any = adminClient
    .from('profiles')
    .select('id,display_name,avatar_url,user_type')
    .in('user_type', ['creator', 'verified_creator'])
    .order('display_name', { ascending: true })
  if (search) query = query.ilike('display_name', `%${search.replace(/[%_,()]/g, '')}%`)
  const { data, error } = await query.range(page * pageSize, page * pageSize + pageSize)
  if (error) {
    console.error('[admin/balances GET]', error)
    return NextResponse.json({ error: 'Balances query failed' }, { status: 500 })
  }

  const rows = (data ?? []).slice(0, pageSize)
  const ids = rows.map((row: any) => row.id)
  let balances = new Map<string, number>()
  if (ids.length) {
    const { data: ledger } = await adminClient
      .from('earnings_ledger')
      .select('user_id,amount_cents')
      .in('user_id', ids)
    balances = (ledger ?? []).reduce((map: Map<string, number>, row: any) => map.set(row.user_id, (map.get(row.user_id) ?? 0) + row.amount_cents), new Map<string, number>())
  }

  const withBalances = rows
    .map((row: any) => ({ ...row, balance_cents: balances.get(row.id) ?? 0 }))
    .sort((a: any, b: any) => b.balance_cents - a.balance_cents)

  return NextResponse.json({ data: withBalances, hasMore: (data ?? []).length > pageSize })
}
