import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createNotification } from '@/lib/notify'
import { sendPushToUser } from '@/lib/sendPush'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

// POST /api/notify/comment
// Fires after a comment is inserted. Sends at most one notification per recipient.
// Body: {
//   commentId, reelId, authorId, authorName,
//   creatorId,
//   parentAuthorId?,    // defined when this is a reply
//   mentionedUserIds?,  // array of user IDs @mentioned in the body
// }
export async function POST(req: NextRequest) {
  const {
    commentId, reelId, authorId, authorName,
    creatorId, parentAuthorId, mentionedUserIds = [],
  } = await req.json()
  if (!commentId || !reelId || !authorId || !creatorId) {
    return NextResponse.json({ ok: false })
  }

  const deepLink = `/feed?reel=${reelId}&comment=${commentId}`
  const notified = new Set<string>()

  const notify = async (userId: string, title: string, body: string) => {
    if (notified.has(userId) || userId === authorId) return
    notified.add(userId)
    await Promise.allSettled([
      createNotification(supabaseAdmin, {
        userId, type: 'comment', title, body,
        referenceId: commentId, referenceType: 'comment',
      }),
      sendPushToUser(supabaseAdmin, userId, { title, body, url: deepLink }).catch(() => {}),
    ])
  }

  // 1. Reel creator (not for own comments)
  await notify(
    creatorId,
    `${authorName} commented on your reel`,
    authorName,
  )

  // 2. Parent comment author (reply notification; dedupe if same as creator)
  if (parentAuthorId) {
    await notify(
      parentAuthorId,
      `${authorName} replied to your comment`,
      authorName,
    )
  }

  // 3. Mentioned users
  for (const uid of mentionedUserIds as string[]) {
    await notify(uid, `${authorName} mentioned you in a comment`, authorName)
  }

  return NextResponse.json({ ok: true })
}
