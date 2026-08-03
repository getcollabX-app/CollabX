import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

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
