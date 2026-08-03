import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/server/adminAuth'

export async function GET(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: auth } = await adminClient.auth.getUser(token)
  const userId = auth.user?.id
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: overrides, error } = await adminClient.from('admin_content_overrides').select('content_type,content_id,queue_position').eq('viewer_id', userId).order('queue_position')
  if (error) return NextResponse.json({ error: 'Override query failed' }, { status: 500 })
  const reelIds = (overrides ?? []).filter(row => row.content_type === 'reel').map(row => row.content_id)
  const cardIds = (overrides ?? []).filter(row => row.content_type === 'card').map(row => row.content_id)
  const [{ data: reels }, { data: listings }, { data: blocks }] = await Promise.all([
    reelIds.length ? adminClient.from('reels').select('id,creator_id,video_url,thumbnail_url,caption,token_count,like_count,comment_count,created_at,filter_name,text_overlays,speed,original_volume,music_title,profiles!creator_id(display_name,avatar_url,cx_verified,city,banned,suspended)').in('id', reelIds) : Promise.resolve({ data: [] }),
    cardIds.length ? adminClient.from('creator_listings').select('id,profile_id,content_type,categories,rating,roster_price,roster_perks,visible,setup_complete,profiles!profile_id(display_name,city,bio,avatar_url,base_rate,rates,subscription_price,available_now,cx_verified,discovery_card_urls,gender,date_of_birth,banned,suspended)').in('profile_id', cardIds) : Promise.resolve({ data: [] }),
    adminClient.from('blocked_users').select('blocker_id,blocked_id').or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`),
  ])
  const blocked = new Set((blocks ?? []).map(row => row.blocker_id === userId ? row.blocked_id : row.blocker_id))
  const reelMap = new Map((reels ?? []).filter((row: any) => row.creator_id !== userId && !blocked.has(row.creator_id) && !row.profiles?.banned && !row.profiles?.suspended && row.video_url).map((row: any) => [row.id, { ...row, display_name: row.profiles?.display_name, avatar_url: row.profiles?.avatar_url, cx_verified: row.profiles?.cx_verified, city: row.profiles?.city, candidate_type: 'organic', admin_override: true }]))
  const cardMap = new Map((listings ?? []).filter((row: any) => row.profile_id !== userId && !blocked.has(row.profile_id) && row.visible && row.setup_complete && !row.profiles?.banned && !row.profiles?.suspended && Array.isArray(row.profiles?.discovery_card_urls) && row.profiles.discovery_card_urls.length).map((row: any) => [row.profile_id, { listing_id: row.id, profile_id: row.profile_id, content_type: row.content_type, categories: row.categories, rating: row.rating, roster_price: row.roster_price, roster_perks: row.roster_perks, ...row.profiles, age: row.profiles?.date_of_birth ? Math.floor((Date.now() - new Date(row.profiles.date_of_birth).getTime()) / 31_557_600_000) : null, candidate_type: 'organic', admin_override: true }]))
  return NextResponse.json({ reels: reelIds.map(id => reelMap.get(id)).filter(Boolean), cards: cardIds.map(id => cardMap.get(id)).filter(Boolean) })
}
