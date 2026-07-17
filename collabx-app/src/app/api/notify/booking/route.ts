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
  const { type, fanId, creatorId, conversationId } = await req.json()
  if (!type) return NextResponse.json({ ok: false })

  const convUrl = conversationId
    ? `/messages?conv=${conversationId}`
    : '/bookings'

  // ── Creator-targeted ──────────────────────────────────────────────────────

  if (type === 'created' && creatorId) {
    const { data: adminData } = await supabase.auth.admin.getUserById(creatorId)
    const creatorEmail = adminData?.user?.email
    const { data: fanProfile } = await supabase.from('profiles').select('display_name').eq('id', fanId ?? '').maybeSingle()
    const fanName = (fanProfile as any)?.display_name ?? 'Someone'
    await Promise.allSettled([
      creatorEmail ? sendEmail(creatorEmail, 'New booking request', emailTemplate('New booking request', 'You have a new booking request.', 'View', `https://collabxapp.com${convUrl}`)) : Promise.resolve(),
      createNotification(supabase, { userId: creatorId, type: 'booking', title: 'New booking request', body: `${fanName} wants to book you`, referenceType: 'booking', referenceId: conversationId }),
      sendPushToUser(supabase, creatorId, { title: 'New booking request', body: `${fanName} wants to book you`, url: convUrl }).catch(() => {}),
    ])
    return NextResponse.json({ ok: true })
  }

  if (type === 'paid' && creatorId) {
    const { data: adminData } = await supabase.auth.admin.getUserById(creatorId)
    const creatorEmail = adminData?.user?.email
    await Promise.allSettled([
      creatorEmail ? sendEmail(creatorEmail, 'Booking payment received', emailTemplate('Payment received', 'Your booking has been paid. The booking is confirmed.', 'View', `https://collabxapp.com${convUrl}`)) : Promise.resolve(),
      createNotification(supabase, { userId: creatorId, type: 'booking', title: 'Payment received', body: 'Your booking has been paid and confirmed.', referenceType: 'booking', referenceId: conversationId }),
      sendPushToUser(supabase, creatorId, { title: 'Payment received', body: 'Your booking is confirmed.', url: convUrl }).catch(() => {}),
    ])
    return NextResponse.json({ ok: true })
  }

  if (type === 'setup_reminder' && creatorId) {
    await Promise.allSettled([
      createNotification(supabase, { userId: creatorId, type: 'booking', title: 'Set up bookings', body: 'A fan tried to book you. Add a rate or enable offers in Manage Bookings.', referenceType: 'booking' }),
      sendPushToUser(supabase, creatorId, { title: 'Set up bookings', body: 'A fan tried to book you. Tap to configure.', url: '/me/bookings' }).catch(() => {}),
    ])
    return NextResponse.json({ ok: true })
  }

  // ── Booker/fan-targeted ───────────────────────────────────────────────────
  if (!fanId) return NextResponse.json({ ok: false })
  const { data: adminData } = await supabase.auth.admin.getUserById(fanId)
  const fanEmail = adminData?.user?.email

  if (type === 'awaiting_payment' || type === 'accepted') {
    await Promise.allSettled([
      fanEmail ? sendEmail(fanEmail, 'Booking accepted — payment required', emailTemplate('Booking accepted', 'Your booking was accepted! Complete payment to confirm.', 'Pay Now', `https://collabxapp.com${convUrl}`)) : Promise.resolve(),
      createNotification(supabase, { userId: fanId, type: 'booking', title: 'Booking accepted', body: 'Complete payment to confirm your session.', referenceType: 'booking', referenceId: conversationId }),
      sendPushToUser(supabase, fanId, { title: 'Booking accepted', body: 'Tap to pay and confirm.', url: convUrl }).catch(() => {}),
    ])
  } else if (type === 'confirmed') {
    await Promise.allSettled([
      fanEmail ? sendEmail(fanEmail, 'Booking confirmed!', emailTemplate('Booking confirmed', 'Your booking is confirmed. Get ready!', 'View', `https://collabxapp.com${convUrl}`)) : Promise.resolve(),
      createNotification(supabase, { userId: fanId, type: 'booking', title: 'Booking confirmed', body: 'Your session is locked in.', referenceType: 'booking', referenceId: conversationId }),
      sendPushToUser(supabase, fanId, { title: 'Booking confirmed', body: 'Your session is locked in.', url: convUrl }).catch(() => {}),
    ])
  } else if (type === 'declined') {
    await Promise.allSettled([
      fanEmail ? sendEmail(fanEmail, 'Booking update', emailTemplate('Booking declined', 'Your booking request was declined.', 'Discover Creators', 'https://collabxapp.com/discover')) : Promise.resolve(),
      createNotification(supabase, { userId: fanId, type: 'booking', title: 'Booking declined', body: 'Your request was declined.', referenceType: 'booking', referenceId: conversationId }),
      sendPushToUser(supabase, fanId, { title: 'Booking declined', body: 'Your request was declined.', url: convUrl }).catch(() => {}),
    ])
  } else if (type === 'countered') {
    // counterFrom tells us which party countered; notify the OTHER party
    // fanId here is the recipient of the counter notification
    await Promise.allSettled([
      fanEmail ? sendEmail(fanEmail, 'Counter offer received', emailTemplate('New terms proposed', 'New booking terms were proposed. Tap to respond.', 'View', `https://collabxapp.com${convUrl}`)) : Promise.resolve(),
      createNotification(supabase, { userId: fanId, type: 'booking', title: 'Counter offer received', body: 'New terms proposed. Tap to respond.', referenceType: 'booking', referenceId: conversationId }),
      sendPushToUser(supabase, fanId, { title: 'Counter offer received', body: 'New terms proposed. Tap to respond.', url: convUrl }).catch(() => {}),
    ])
  }

  return NextResponse.json({ ok: true })
}
