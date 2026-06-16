import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendEmail, emailTemplate } from '@/lib/email'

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
    await sendEmail(
      creatorEmail,
      'New booking request',
      emailTemplate(
        'New booking request',
        'You have a new booking request. Check your Bookings tab to respond.',
        'View Booking',
        'https://collabxapp.com/bookings',
      ),
    )
    return NextResponse.json({ ok: true })
  }

  // Fan/booker-targeted notifications
  if (!fanId) return NextResponse.json({ ok: false })
  const { data: adminData } = await supabase.auth.admin.getUserById(fanId)
  const fanEmail = adminData?.user?.email
  if (!fanEmail) return NextResponse.json({ ok: false })

  if (type === 'awaiting_payment') {
    await sendEmail(
      fanEmail,
      'Booking approved — payment required',
      emailTemplate(
        'Booking approved',
        'Your booking was approved! Complete payment to confirm your session.',
        'Pay Now',
        'https://collabxapp.com/bookings',
      ),
    )
  } else if (type === 'confirmed') {
    await sendEmail(
      fanEmail,
      'Booking confirmed!',
      emailTemplate(
        'Booking confirmed',
        'Your booking has been confirmed. Get ready!',
        'View Booking',
        'https://collabxapp.com/bookings',
      ),
    )
  } else if (type === 'declined') {
    await sendEmail(
      fanEmail,
      'Booking update',
      emailTemplate(
        'Booking declined',
        'Your booking request was declined. Browse other creators on CollabX.',
        'Discover Creators',
        'https://collabxapp.com/discover',
      ),
    )
  } else if (type === 'countered') {
    await sendEmail(
      fanEmail,
      'Counter offer from creator',
      emailTemplate(
        'New terms proposed',
        'The creator has proposed different booking terms. Check your Bookings tab to respond.',
        'View Booking',
        'https://collabxapp.com/bookings',
      ),
    )
  }

  return NextResponse.json({ ok: true })
}
