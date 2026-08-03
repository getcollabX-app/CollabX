import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const [campaigns, events, reels, cards] = await Promise.all([
    adminClient.from('marketing_campaigns').select('*').order('created_at', { ascending: false }),
    adminClient.from('marketing_campaign_events').select('campaign_id,impressed_at,clicked_at'),
    adminClient.from('reels').select('id,caption,thumbnail_url,profiles!creator_id(display_name)').order('created_at', { ascending: false }).limit(300),
    adminClient.from('creator_listings').select('profile_id,profiles!profile_id(display_name,avatar_url,discovery_card_urls)').eq('visible', true).limit(300),
  ])
  const error = campaigns.error ?? events.error ?? reels.error ?? cards.error
  if (error) return NextResponse.json({ error: 'Marketing query failed' }, { status: 500 })
  const stats = new Map<string, { impressions: number; clicks: number }>()
  for (const event of events.data ?? []) { const current = stats.get(event.campaign_id) ?? { impressions: 0, clicks: 0 }; if (event.impressed_at) current.impressions++; if (event.clicked_at) current.clicks++; stats.set(event.campaign_id, current) }
  return NextResponse.json({ campaigns: (campaigns.data ?? []).map(row => ({ ...row, ...(stats.get(row.id) ?? { impressions: 0, clicks: 0 }) })), reels: reels.data ?? [], cards: cards.data ?? [] })
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  if (body.action === 'status') {
    if (typeof body.id !== 'string' || !['active','paused','ended'].includes(body.status)) return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    const { error } = await adminClient.from('marketing_campaigns').update({ status: body.status, updated_at: new Date().toISOString() }).eq('id', body.id)
    return error ? NextResponse.json({ error: 'Update failed' }, { status: 500 }) : NextResponse.json({ success: true })
  }
  const { name, contentType, contentId, placementPosition, endsAt } = body
  if (typeof name !== 'string' || !name.trim() || !['reel','card'].includes(contentType) || typeof contentId !== 'string') return NextResponse.json({ error: 'Invalid campaign' }, { status: 400 })
  const exists = contentType === 'reel'
    ? await adminClient.from('reels').select('id').eq('id', contentId).maybeSingle()
    : await adminClient.from('creator_listings').select('profile_id').eq('profile_id', contentId).maybeSingle()
  if (!exists.data) return NextResponse.json({ error: 'Content not found' }, { status: 404 })
  const { error } = await adminClient.from('marketing_campaigns').insert({ name: name.trim().slice(0,120), content_type: contentType, content_id: contentId, placement_position: Math.max(0, Math.min(100, Number(placementPosition) || 0)), status: 'active', ends_at: endsAt || null })
  return error ? NextResponse.json({ error: 'Campaign creation failed' }, { status: 500 }) : NextResponse.json({ success: true })
}
