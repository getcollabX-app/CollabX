import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendEmail, emailTemplate } from '@/lib/email'
import { createNotification } from '@/lib/notify'
import { sendPushToUser } from '@/lib/sendPush'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const { type, fanId, creatorId } = await req.json()
  if (!type) return NextResponse.json({ ok: false })

  // Creator-targeted notifications
  if (type === 'created' && creatorId) {
    const { data: adminData } = await supabase.auth.admin.getUserById(creatorId)
    const creatorEmail = adminData?.user?.email
    if (!creatorEmail) return NextResponse.json({ ok: false })
    // Look up fan name for push body
    const { data: fanProfile } = await supabase.from('profiles').select('display_name').eq('id', fanId ?? '').maybeSingle()
    const fanName = (fanProfile as any)?.display_name ?? 'Someone'
    await Promise.allSettled([
      sendEmail(
        creatorEmail,
        'New booking request',
        emailTemplate(
          'New booking request',
          'You have a new booking request. Check your Bookings tab to respond.',
          'View Booking',
          'https://collabxapp.com/bookings',
        ),
      ),
      createNotification(supabase, {
        userId: creatorId,
        type: 'booking',
        title: 'New booking request',
        body: 'Check your Bookings tab to respond.',
        referenceType: 'booking',
      }),
      sendPushToUser(supabase, creatorId, { title: 'New booking request', body: `${fanName} wants to book you`, url: '/bookings' }).catch(() => {}),
    ])
    return NextResponse.json({ ok: true })
  }

  // Fan/booker-targeted notifications
  if (!fanId) return NextResponse.json({ ok: false })
  const { data: adminData } = await supabase.auth.admin.getUserById(fanId)
  const fanEmail = adminData?.user?.email
  if (!fanEmail) return NextResponse.json({ ok: false })

  if (type === 'awaiting_payment') {
    await Promise.allSettled([
      sendEmail(fanEmail, 'Booking approved — payment required', emailTemplate('Booking approved', 'Your booking was approved! Complete payment to confirm your session.', 'Pay Now', 'https://collabxapp.com/bookings')),
      createNotification(supabase, { userId: fanId, type: 'booking', title: 'Booking approved', body: 'Complete payment to confirm your session.', referenceType: 'booking' }),
      sendPushToUser(supabase, fanId, { title: 'Booking approved', body: 'Complete payment to confirm your session.', url: '/bookings' }).catch(() => {}),
    ])
  } else if (type === 'confirmed') {
    await Promise.allSettled([
      sendEmail(fanEmail, 'Booking confirmed!', emailTemplate('Booking confirmed', 'Your booking has been confirmed. Get ready!', 'View Booking', 'https://collabxapp.com/bookings')),
      createNotification(supabase, { userId: fanId, type: 'booking', title: 'Booking confirmed', body: 'Your session is locked in. Get ready!', referenceType: 'booking' }),
      sendPushToUser(supabase, fanId, { title: 'Booking confirmed', body: 'Your session is locked in. Get ready!', url: '/bookings' }).catch(() => {}),
    ])
  } else if (type === 'declined') {
    await Promise.allSettled([
      sendEmail(fanEmail, 'Booking update', emailTemplate('Booking declined', 'Your booking request was declined. Browse other creators on CollabX.', 'Discover Creators', 'https://collabxapp.com/discover')),
      createNotification(supabase, { userId: fanId, type: 'booking', title: 'Booking declined', body: 'Your request was declined. Browse other creators.', referenceType: 'booking' }),
      sendPushToUser(supabase, fanId, { title: 'Booking declined', body: 'Your request was declined.', url: '/bookings' }).catch(() => {}),
    ])
  } else if (type === 'countered') {
    await Promise.allSettled([
      sendEmail(fanEmail, 'Counter offer from creator', emailTemplate('New terms proposed', 'The creator has proposed different booking terms. Check your Bookings tab to respond.', 'View Booking', 'https://collabxapp.com/bookings')),
      createNotification(supabase, { userId: fanId, type: 'booking', title: 'Counter offer received', body: 'The creator proposed new terms. Tap to respond.', referenceType: 'booking' }),
      sendPushToUser(supabase, fanId, { title: 'Counter offer received', body: 'The creator proposed new terms. Tap to respond.', url: '/bookings' }).catch(() => {}),
    ])
  }

  return NextResponse.json({ ok: true })
}
