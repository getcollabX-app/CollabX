import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendEmail, emailTemplate } from '@/lib/email'
import { createNotification } from '@/lib/notify'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const { recipientId } = await req.json()
  if (!recipientId) return NextResponse.json({ ok: false })

  const { data: profile } = await supabase
    .from('profiles')
    .select('last_active')
    .eq('id', recipientId)
    .single()

  if (profile?.last_active) {
    const lastActive = new Date(profile.last_active).getTime()
    if (Date.now() - lastActive < 10 * 60 * 1000) {
      return NextResponse.json({ ok: false, reason: 'recent' })
    }
  }

  const { data: adminData } = await supabase.auth.admin.getUserById(recipientId)
  const recipientEmail = adminData?.user?.email
  if (!recipientEmail) return NextResponse.json({ ok: false })

  await Promise.allSettled([
    sendEmail(
      recipientEmail,
      'New message on CollabX',
      emailTemplate(
        'New message',
        'You have a new message waiting.',
        'Read Message',
        'https://collabxapp.com/roster',
      ),
    ),
    createNotification(supabase, {
      userId: recipientId,
      type: 'message',
      title: 'New message',
      body: 'You have a new message waiting.',
      referenceType: 'message',
    }),
  ])

  return NextResponse.json({ ok: true })
}
