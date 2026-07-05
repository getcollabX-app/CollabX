import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createNotification } from '@/lib/notify'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const { swipedId, swiperId, isMatch, matcherName, swipedName } = await req.json()
  if (!swipedId) return NextResponse.json({ ok: false })

  if (isMatch && swiperId) {
    await Promise.allSettled([
      createNotification(supabaseAdmin, {
        userId: swipedId,
        type: 'match',
        title: "It's a match!",
        body: matcherName ? `You and ${matcherName} liked each other` : 'You matched!',
        referenceType: 'match',
      }),
      createNotification(supabaseAdmin, {
        userId: swiperId,
        type: 'match',
        title: "It's a match!",
        body: swipedName ? `You and ${swipedName} liked each other` : 'You matched!',
        referenceType: 'match',
      }),
    ])
  } else {
    await createNotification(supabaseAdmin, {
      userId: swipedId,
      type: 'like',
      title: 'You have a new like',
      referenceType: 'like',
    })
  }

  return NextResponse.json({ ok: true })
}
