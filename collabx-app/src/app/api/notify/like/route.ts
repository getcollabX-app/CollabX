import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendPushToUser } from '@/lib/sendPush'

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return NextResponse.json({ ok: false }, { status: 401 })
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !authData.user) return NextResponse.json({ ok: false }, { status: 401 })
  const { swipedId } = await req.json()
  const swiperId = authData.user.id
  if (!swipedId || swipedId === swiperId) return NextResponse.json({ ok: false }, { status: 400 })
  const { data: swipe } = await supabaseAdmin.from('swipe_likes').select('id').eq('swiper_id', swiperId).eq('swiped_id', swipedId).eq('swipe_type', 'right').maybeSingle()
  if (!swipe) return NextResponse.json({ ok: false }, { status: 403 })
  const { data: mutual } = await supabaseAdmin.from('swipe_likes').select('id').eq('swiper_id', swipedId).eq('swiped_id', swiperId).eq('swipe_type', 'right').maybeSingle()
  const [{ data: swiper }, { data: swiped }] = await Promise.all([
    supabaseAdmin.from('profiles').select('display_name').eq('id', swiperId).maybeSingle(),
    supabaseAdmin.from('profiles').select('display_name').eq('id', swipedId).maybeSingle(),
  ])
  if (!mutual) {
    const { error } = await supabaseAdmin.from('notifications').insert({ user_id: swipedId, type: 'like', title: 'You have a new like', reference_id: swipe.id, reference_type: 'like' })
    if (!error) await sendPushToUser(supabaseAdmin, swipedId, { title: 'CollabX', body: 'You have a new like 💜', url: '/likes' }).catch(() => {})
    return NextResponse.json({ ok: true })
  }
  const lo = swiperId < swipedId ? swiperId : swipedId
  const hi = swiperId < swipedId ? swipedId : swiperId
  const { data: match } = await supabaseAdmin.from('matches').select('id').eq('profile_a', lo).eq('profile_b', hi).maybeSingle()
  if (!match) return NextResponse.json({ ok: false }, { status: 409 })
  const targets = [
    { id: swipedId, body: swiper?.display_name ? `You and ${swiper.display_name} liked each other` : 'You matched!' },
    { id: swiperId, body: swiped?.display_name ? `You and ${swiped.display_name} liked each other` : 'You matched!' },
  ]
  for (const target of targets) {
    const { error } = await supabaseAdmin.from('notifications').insert({ user_id: target.id, type: 'match', title: "It's a match!", body: target.body, reference_id: match.id, reference_type: 'match' })
    if (!error) await sendPushToUser(supabaseAdmin, target.id, { title: "It's a Match!", body: target.body, url: '/chat' }).catch(() => {})
  }
  return NextResponse.json({ ok: true })
}
