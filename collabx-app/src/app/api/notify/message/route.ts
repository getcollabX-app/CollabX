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
  const { recipientId, senderName, messagePreview } = await req.json()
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

  const pushTitle = senderName ?? 'CollabX'
  const pushBody = messagePreview
    ? messagePreview.slice(0, 50)
    : 'You have a new message waiting.'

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
      title: pushTitle,
      body: pushBody,
      referenceType: 'message',
    }),
    sendPushToUser(supabase, recipientId, { title: pushTitle, body: pushBody, url: '/chat' }).catch(() => {}),
  ])

  return NextResponse.json({ ok: true })
}
