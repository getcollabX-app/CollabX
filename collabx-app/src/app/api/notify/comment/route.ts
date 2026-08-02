import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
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

  const { commentId } = await req.json()
  if (!commentId) return NextResponse.json({ ok: false }, { status: 400 })
  const { data: comment } = await supabaseAdmin.from('comments')
    .select('id,reel_id,author_id,parent_id,deleted_at').eq('id', commentId).maybeSingle()
  if (!comment || comment.deleted_at || comment.author_id !== authData.user.id) {
    return NextResponse.json({ ok: false }, { status: 403 })
  }

  const [{ data: author }, { data: reel }, { data: parent }, { data: mentions }] = await Promise.all([
    supabaseAdmin.from('profiles').select('display_name').eq('id', comment.author_id).maybeSingle(),
    supabaseAdmin.from('reels').select('creator_id').eq('id', comment.reel_id).maybeSingle(),
    comment.parent_id ? supabaseAdmin.from('comments').select('author_id').eq('id', comment.parent_id).maybeSingle() : Promise.resolve({ data: null }),
    supabaseAdmin.from('comment_mentions').select('mentioned_user_id').eq('comment_id', comment.id),
  ])
  if (!reel) return NextResponse.json({ ok: false }, { status: 400 })

  const authorName = author?.display_name ?? 'Someone'
  const deepLink = `/feed?reel=${comment.reel_id}&comment=${comment.id}`
  const recipients = new Map<string, string>()
  if (reel.creator_id !== comment.author_id) recipients.set(reel.creator_id, `${authorName} commented on your reel`)
  if (parent?.author_id && parent.author_id !== comment.author_id) recipients.set(parent.author_id, `${authorName} replied to your comment`)
  for (const mention of mentions ?? []) {
    if (mention.mentioned_user_id !== comment.author_id) recipients.set(mention.mentioned_user_id, `${authorName} mentioned you in a comment`)
  }

  for (const [userId, title] of recipients) {
    const { error } = await supabaseAdmin.from('notifications').insert({
      user_id: userId, type: 'comment', title, body: authorName,
      reference_id: comment.id, reference_type: 'comment',
    })
    if (!error) await sendPushToUser(supabaseAdmin, userId, { title, body: authorName, url: deepLink }).catch(() => {})
  }
  return NextResponse.json({ ok: true })
}
