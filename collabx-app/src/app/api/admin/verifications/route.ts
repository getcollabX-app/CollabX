import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const ADMIN_USER_ID = process.env.ADMIN_USER_ID ?? '88806565-01b8-49ea-b518-2afa3be4da04'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

async function assertAdmin(req: NextRequest): Promise<boolean> {
  const auth = req.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) return false
  const { data: { user } } = await supabaseAdmin.auth.getUser(token)
  return user?.id === ADMIN_USER_ID
}

// GET /api/admin/verifications?status=pending|reviewed
export async function GET(req: NextRequest) {
  if (!(await assertAdmin(req))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const status = new URL(req.url).searchParams.get('status') ?? 'pending'
  let q = supabaseAdmin
    .from('verifications' as any)
    .select('id, profile_id, status, selfie_url, x_handle, onlyfans_handle, fansly_handle, chaturbate_handle, submitted_at')
    .order('submitted_at', { ascending: false })
  q = status === 'pending'
    ? (q as any).eq('status', 'pending')
    : (q as any).in('status', ['approved', 'rejected'])

  const { data, error } = await (q as any)
  if (error) {
    console.error('[admin/verifications GET]', error)
    return NextResponse.json({ error: 'Query failed' }, { status: 500 })
  }

  const rows: any[] = data ?? []
  const rowsWithSignedSelfies = await Promise.all(rows.map(async (row: any) => {
    if (!row.selfie_url || /^https?:\/\//i.test(row.selfie_url)) return row
    const { data: signed } = await supabaseAdmin.storage
      .from('private-content')
      .createSignedUrl(row.selfie_url, 60 * 15)
    return { ...row, selfie_url: signed?.signedUrl ?? null }
  }))
  const profileIds = [...new Set(rowsWithSignedSelfies.map((r: any) => r.profile_id).filter(Boolean))] as string[]
  let profileMap: Record<string, any> = {}
  if (profileIds.length) {
    const { data: profiles } = await supabaseAdmin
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
  if (!(await assertAdmin(req))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { action, id, profile_id } = await req.json()
  if (!action || !id || !profile_id) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  if (action === 'approve') {
    const { error } = await supabaseAdmin.rpc('review_verification' as any, {
      p_verification_id: id,
      p_profile_id: profile_id,
      p_action: 'approve',
    } as any)
    if (error) {
      console.error('[admin/verifications approve]', error)
      return NextResponse.json({ error: 'Approve failed' }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  }

  if (action === 'reject') {
    const { error } = await supabaseAdmin.rpc('review_verification' as any, {
      p_verification_id: id,
      p_profile_id: profile_id,
      p_action: 'reject',
    } as any)
    if (error) {
      console.error('[admin/verifications reject]', error)
      return NextResponse.json({ error: 'Reject failed' }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
