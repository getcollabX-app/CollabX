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

// POST /api/admin/users/suspend  body: { profile_id: string, suspended: boolean }
export async function POST(req: NextRequest) {
  if (!(await assertAdmin(req))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json()
  const { profile_id, suspended } = body
  if (!profile_id || typeof suspended !== 'boolean') {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  const { error } = await supabaseAdmin
    .from('profiles')
    .update({ suspended } as any)
    .eq('id', profile_id)

  if (error) {
    console.error('[admin/users/suspend]', error)
    return NextResponse.json({ error: 'Update failed' }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
