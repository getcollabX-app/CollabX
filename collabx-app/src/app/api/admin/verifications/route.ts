import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

// GET /api/admin/verifications?status=pending|reviewed
export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const status = new URL(req.url).searchParams.get('status') ?? 'pending'
  let q = adminClient
    .from('verifications' as any)
    .select('id, profile_id, status, selfie_url, x_handle, onlyfans_handle, fansly_handle, chaturbate_handle, submitted_at, reviewed_at, reviewer_notes')
    .order('submitted_at', { ascending: false })
  q = status === 'pending'
    ? (q as any).in('status', ['pending', 'needs_info']).order('status', { ascending: false })
    : (q as any).in('status', ['approved', 'rejected'])

  const { data, error } = await (q as any)
  if (error) {
    console.error('[admin/verifications GET]', error)
    return NextResponse.json({ error: 'Query failed' }, { status: 500 })
  }

  const rows: any[] = data ?? []
  const rowsWithSignedSelfies = await Promise.all(rows.map(async (row: any) => {
    if (!row.selfie_url || /^https?:\/\//i.test(row.selfie_url)) return row
    const { data: signed } = await adminClient.storage
      .from('private-content')
      .createSignedUrl(row.selfie_url, 60 * 15)
    return { ...row, selfie_url: signed?.signedUrl ?? null }
  }))
  const profileIds = [...new Set(rowsWithSignedSelfies.map((r: any) => r.profile_id).filter(Boolean))] as string[]
  let profileMap: Record<string, any> = {}
  if (profileIds.length) {
    const { data: profiles } = await adminClient
      .from('profiles')
      .select('id, display_name, avatar_url')
      .in('id', profileIds)
    profileMap = Object.fromEntries((profiles ?? []).map((p: any) => [p.id, p]))
  }

  return NextResponse.json({
    data: rowsWithSignedSelfies.map((r: any) => ({ ...r, profile: profileMap[r.profile_id] ?? null })),
  })
}

// POST /api/admin/verifications  body: { action: 'approve'|'reject', id, profile_id }
export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req)
  if (!admin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { action, id, profile_id, reason } = await req.json()
  if (!action || !id || !profile_id) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  if (action === 'approve') {
    const { error } = await adminClient.rpc('review_verification' as any, {
      p_verification_id: id,
      p_profile_id: profile_id,
      p_action: 'approve',
      p_reason: null,
      p_admin_id: admin.id,
    } as any)
    if (error) {
      console.error('[admin/verifications approve]', error)
      return NextResponse.json({ error: 'Approve failed' }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  }

  if (action === 'reject') {
    if (typeof reason !== 'string' || !reason.trim()) return NextResponse.json({ error: 'A reason is required' }, { status: 400 })
    const { error } = await adminClient.rpc('review_verification' as any, {
      p_verification_id: id,
      p_profile_id: profile_id,
      p_action: 'reject',
      p_reason: reason.trim().slice(0, 1000),
      p_admin_id: admin.id,
    } as any)
    if (error) {
      console.error('[admin/verifications reject]', error)
      return NextResponse.json({ error: 'Reject failed' }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
