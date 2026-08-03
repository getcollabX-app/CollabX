import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })

function streamUid(url: unknown) {
  if (typeof url !== 'string') return null
  try {
    const parsed = new URL(url)
    if (parsed.hostname !== 'videodelivery.net') return null
    return parsed.pathname.split('/').filter(Boolean)[0] ?? null
  } catch { return null }
}

async function deleteStream(uid: string | null) {
  if (!uid) return true
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/stream/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_STREAM_TOKEN}` },
  })
  return response.ok || response.status === 404
}

async function ownsStream(uid: string, userId: string) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/stream/${encodeURIComponent(uid)}`, {
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_STREAM_TOKEN}` },
  })
  if (!response.ok) return false
  const body = await response.json().catch(() => null)
  return body?.result?.meta?.creator === userId
}

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: authData, error: authError } = await admin.auth.getUser(token)
  const userId = authData.user?.id
  if (authError || !userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const action = body?.action
  if (!['create', 'replace', 'delete'].includes(action)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const nextUid = streamUid(body?.videoUrl)
  const allowed = {
    video_url: body?.videoUrl,
    thumbnail_url: typeof body?.thumbnailUrl === 'string' ? body.thumbnailUrl : null,
    caption: typeof body?.caption === 'string' ? body.caption.slice(0, 500) : null,
    trim_start: Number.isFinite(body?.trimStart) ? body.trimStart : 0,
    trim_end: Number.isFinite(body?.trimEnd) ? body.trimEnd : null,
    filter_name: typeof body?.filterName === 'string' ? body.filterName : 'normal',
    text_overlays: Array.isArray(body?.textOverlays) ? body.textOverlays : [],
    music_url: typeof body?.musicUrl === 'string' && body.musicUrl ? body.musicUrl : null,
    music_title: typeof body?.musicTitle === 'string' && body.musicTitle ? body.musicTitle : null,
    speed: Number.isFinite(body?.speed) ? body.speed : 1,
    original_volume: Number.isFinite(body?.originalVolume) ? body.originalVolume : 1,
    music_volume: Number.isFinite(body?.musicVolume) ? body.musicVolume : 0,
  }

  if (action === 'create') {
    if (!nextUid || !allowed.thumbnail_url) return NextResponse.json({ error: 'Invalid Reel media' }, { status: 400 })
    if (!(await ownsStream(nextUid, userId))) return NextResponse.json({ error: 'Reel media is not owned by this account' }, { status: 403 })
    const { data: created, error: createError } = await admin.from('reels').insert({ creator_id: userId, ...allowed, token_count: 0 } as any).select('id').single()
    if (createError || !created) {
      await deleteStream(nextUid)
      console.error('[stream/manage-reel] create failed', createError?.message)
      return NextResponse.json({ error: 'Could not publish Reel' }, { status: 500 })
    }
    return NextResponse.json({ success: true, reelId: created.id })
  }

  const reelId = body?.reelId
  if (typeof reelId !== 'string') return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const { data: reel, error: reelError } = await admin.from('reels').select('id,creator_id,video_url').eq('id', reelId).maybeSingle()
  if (reelError) return NextResponse.json({ error: 'Could not load reel' }, { status: 500 })
  if (!reel || reel.creator_id !== userId) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const oldUid = streamUid(reel.video_url)

  if (action === 'delete') {
    const { error } = await admin.from('reels').delete().eq('id', reelId).eq('creator_id', userId)
    if (error) return NextResponse.json({ error: 'Could not delete reel' }, { status: 500 })
    const mediaDeleted = await deleteStream(oldUid)
    if (!mediaDeleted) console.error('[stream/manage-reel] orphaned Stream asset', oldUid)
    return NextResponse.json({ success: true, mediaDeleted })
  }

  if (!nextUid || typeof body?.thumbnailUrl !== 'string') return NextResponse.json({ error: 'Invalid replacement media' }, { status: 400 })
  if (!(await ownsStream(nextUid, userId))) return NextResponse.json({ error: 'Replacement media is not owned by this account' }, { status: 403 })
  const { error: updateError } = await admin.from('reels').update(allowed as any).eq('id', reelId).eq('creator_id', userId)
  if (updateError) {
    await deleteStream(nextUid)
    return NextResponse.json({ error: 'Could not replace reel' }, { status: 500 })
  }
  const oldMediaDeleted = oldUid === nextUid ? true : await deleteStream(oldUid)
  if (!oldMediaDeleted) console.error('[stream/manage-reel] orphaned replaced Stream asset', oldUid)
  return NextResponse.json({ success: true, mediaDeleted: oldMediaDeleted })
}
