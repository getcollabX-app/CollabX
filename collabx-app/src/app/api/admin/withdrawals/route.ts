import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

// GET /api/admin/withdrawals?status=pending|completed|cancelled
export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const status = new URL(req.url).searchParams.get('status') ?? 'pending'
  const statuses = status === 'pending' ? ['pending'] : ['completed', 'cancelled', 'failed']

  const { data, error } = await adminClient
    .from('withdrawal_requests' as any)
    .select('id, user_id, amount_cents, status, payout_snapshot, provider_reference, requested_at, updated_at, completed_at')
    .in('status', statuses)
    .order('requested_at', { ascending: status === 'pending' })

  if (error) {
    console.error('[admin/withdrawals GET]', error)
    return NextResponse.json({ error: 'Query failed' }, { status: 500 })
  }

  const rows: any[] = data ?? []
  const userIds = [...new Set(rows.map((r: any) => r.user_id).filter(Boolean))] as string[]
  let profileMap: Record<string, any> = {}
  if (userIds.length) {
    const { data: profiles } = await adminClient
      .from('profiles')
      .select('id, display_name, avatar_url')
      .in('id', userIds)
    profileMap = Object.fromEntries((profiles ?? []).map((p: any) => [p.id, p]))
  }

  return NextResponse.json({
    data: rows.map((r: any) => ({ ...r, user: profileMap[r.user_id] ?? null })),
  })
}

// POST /api/admin/withdrawals  body: { withdrawalId, action: 'complete'|'cancel', providerReference? }
export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req)
  if (!admin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { withdrawalId, action, providerReference } = await req.json()
  if (!withdrawalId || !['complete', 'cancel'].includes(action)) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  const { data, error } = await adminClient.rpc('admin_settle_withdrawal' as any, {
    p_withdrawal_id: withdrawalId,
    p_action: action,
    p_provider_reference: typeof providerReference === 'string' ? providerReference.trim().slice(0, 200) || null : null,
    p_admin_id: admin.id,
  } as any)

  if (error) {
    console.error('[admin/withdrawals POST]', error)
    return NextResponse.json({ error: error.message ?? 'Settle failed' }, { status: 500 })
  }

  return NextResponse.json({ success: true, data })
}
