import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendEmail, emailTemplate } from '@/lib/email'
import { sendPushToUser } from '@/lib/sendPush'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return NextResponse.json({ ok: false }, { status: 401 })
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !authData.user) return NextResponse.json({ ok: false }, { status: 401 })
  const { messageId } = await req.json()
  if (!messageId) return NextResponse.json({ ok: false }, { status: 400 })

  const { data: message } = await supabaseAdmin.from('messages')
    .select('id,conversation_id,sender_id,content').eq('id', messageId).maybeSingle()
  if (!message || message.sender_id !== authData.user.id) return NextResponse.json({ ok: false }, { status: 403 })
  const { data: conversation } = await supabaseAdmin.from('conversations')
    .select('participant_1,participant_2').eq('id', message.conversation_id).maybeSingle()
  if (!conversation || ![conversation.participant_1, conversation.participant_2].includes(message.sender_id)) {
    return NextResponse.json({ ok: false }, { status: 403 })
  }
  const recipientId = conversation.participant_1 === message.sender_id ? conversation.participant_2 : conversation.participant_1
  if (!recipientId || recipientId === message.sender_id) return NextResponse.json({ ok: false }, { status: 400 })

  const [{ data: recipient }, { data: sender }] = await Promise.all([
    supabaseAdmin.from('profiles').select('last_active').eq('id', recipientId).maybeSingle(),
    supabaseAdmin.from('profiles').select('display_name').eq('id', message.sender_id).maybeSingle(),
  ])
  if (recipient?.last_active && Date.now() - new Date(recipient.last_active).getTime() < 10 * 60 * 1000) {
    return NextResponse.json({ ok: false, reason: 'recent' })
  }

  const title = sender?.display_name ?? 'CollabX'
  const body = message.content?.slice(0, 50) || 'You have a new message waiting.'
  const { error: notificationError } = await supabaseAdmin.from('notifications').insert({
    user_id: recipientId, type: 'message', title, body,
    reference_id: message.id, reference_type: 'message',
  })
  if (notificationError) return NextResponse.json({ ok: true, duplicate: notificationError.code === '23505' })

  const { data: recipientAuth } = await supabaseAdmin.auth.admin.getUserById(recipientId)
  await Promise.allSettled([
    recipientAuth?.user?.email ? sendEmail(recipientAuth.user.email, 'New message on CollabX', emailTemplate('New message', 'You have a new message waiting.', 'Read Message', 'https://collabxapp.com/chat')) : Promise.resolve(),
    sendPushToUser(supabaseAdmin, recipientId, { title, body, url: '/chat' }).catch(() => {}),
  ])
  return NextResponse.json({ ok: true })
}
