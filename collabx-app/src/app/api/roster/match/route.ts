import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token)
  const userId = authData.user?.id
  if (authError || !userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { fanId, creatorId, expiresAt } = await req.json()

  if (!fanId || !creatorId || !expiresAt) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }
  if (userId !== fanId && userId !== creatorId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Verify a mutual swipe exists before creating bilateral roster rows
  const [{ data: swipe1 }, { data: swipe2 }] = await Promise.all([
    (supabaseAdmin as any).from('swipe_likes').select('id').eq('swiper_id', fanId).eq('swiped_id', creatorId).maybeSingle(),
    (supabaseAdmin as any).from('swipe_likes').select('id').eq('swiper_id', creatorId).eq('swiped_id', fanId).maybeSingle(),
  ])

  if (!swipe1 || !swipe2) {
    return NextResponse.json({ error: 'No mutual swipe' }, { status: 403 })
  }

  const now = new Date().toISOString()
  const [{ error: e1 }, { error: e2 }] = await Promise.all([
    supabaseAdmin.from('roster').upsert(
      { fan_id: fanId, creator_id: creatorId, status: 'trial', trial_started_at: now, expires_at: expiresAt },
      { onConflict: 'fan_id,creator_id' },
    ),
    supabaseAdmin.from('roster').upsert(
      { fan_id: creatorId, creator_id: fanId, status: 'trial', trial_started_at: now, expires_at: expiresAt },
      { onConflict: 'fan_id,creator_id' },
    ),
  ])

  if (e1 || e2) {
    console.error('[roster/match] upsert errors:', e1, e2)
    return NextResponse.json({ error: 'Failed to create roster' }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
