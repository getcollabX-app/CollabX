import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const userId = new URL(req.url).searchParams.get('userId')
  if (!userId) return NextResponse.json({ error: 'Missing user' }, { status: 400 })
  const [profile, allReels, listings, overrides] = await Promise.all([
    adminClient.from('profiles').select('id,display_name,avatar_url,user_type,created_at').eq('id', userId).maybeSingle(),
    adminClient.from('reels').select('id,creator_id,thumbnail_url,caption,created_at,profiles!creator_id(display_name)').neq('creator_id', userId).order('created_at', { ascending: false }).limit(200),
    adminClient.from('creator_listings').select('profile_id,profiles!profile_id(display_name,avatar_url,discovery_card_urls)').neq('profile_id', userId).eq('visible', true).limit(200),
    adminClient.from('admin_content_overrides').select('content_type,content_id,queue_position').eq('viewer_id', userId).order('queue_position'),
  ])
  if (profile.error || !profile.data) return NextResponse.json({ error: 'User not found' }, { status: 404 })
  if (allReels.error || listings.error || overrides.error) return NextResponse.json({ error: 'Inventory query failed' }, { status: 500 })
  return NextResponse.json({ profile: profile.data, reels: allReels.data ?? [], cards: listings.data ?? [], overrides: overrides.data ?? [] })
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { userId, reelIds, cardIds } = await req.json().catch(() => ({}))
  if (typeof userId !== 'string' || !Array.isArray(reelIds) || !Array.isArray(cardIds) || reelIds.length > 100 || cardIds.length > 100 || ![...reelIds, ...cardIds].every(id => typeof id === 'string')) return NextResponse.json({ error: 'Invalid queue' }, { status: 400 })
  const { error } = await adminClient.rpc('set_admin_content_overrides' as any, { p_viewer_id: userId, p_reel_ids: reelIds, p_card_ids: cardIds } as any)
  if (error) { console.error('[admin/users/detail]', error); return NextResponse.json({ error: 'Could not save queue' }, { status: 500 }) }
  return NextResponse.json({ success: true })
}
