import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createNotification } from '@/lib/notify'
import { sendPushToUser } from '@/lib/sendPush'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const { swipedId, swiperId, isMatch, matcherName, swipedName } = await req.json()
  if (!swipedId) return NextResponse.json({ ok: false })

  if (isMatch && swiperId) {
    const swipedBody = matcherName ? `You and ${matcherName} liked each other` : 'You matched!'
    const swiperBody = swipedName ? `You and ${swipedName} liked each other` : 'You matched!'
    await Promise.allSettled([
      createNotification(supabaseAdmin, { userId: swipedId, type: 'match', title: "It's a match!", body: swipedBody, referenceType: 'match' }),
      createNotification(supabaseAdmin, { userId: swiperId, type: 'match', title: "It's a match!", body: swiperBody, referenceType: 'match' }),
      sendPushToUser(supabaseAdmin, swipedId, { title: "It's a Match!", body: swipedBody, url: '/chat' }).catch(() => {}),
      sendPushToUser(supabaseAdmin, swiperId, { title: "It's a Match!", body: swiperBody, url: '/chat' }).catch(() => {}),
    ])
  } else {
    await Promise.allSettled([
      createNotification(supabaseAdmin, { userId: swipedId, type: 'like', title: 'You have a new like', referenceType: 'like' }),
      sendPushToUser(supabaseAdmin, swipedId, { title: 'CollabX', body: 'You have a new like 💜', url: '/likes' }).catch(() => {}),
    ])
  }

  return NextResponse.json({ ok: true })
}
