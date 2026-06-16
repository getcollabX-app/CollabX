import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendEmail, emailTemplate } from '@/lib/email'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const { type, fanId } = await req.json()
  if (!type || !fanId) return NextResponse.json({ ok: false })

  const { data: adminData } = await supabase.auth.admin.getUserById(fanId)
  const fanEmail = adminData?.user?.email
  if (!fanEmail) return NextResponse.json({ ok: false })

  if (type === 'confirmed') {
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
  }

  return NextResponse.json({ ok: true })
}
