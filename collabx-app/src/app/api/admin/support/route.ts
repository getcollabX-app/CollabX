import { NextRequest, NextResponse } from 'next/server'
import { adminClient, requireAdmin } from '@/lib/server/adminAuth'

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req)
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const conversationId = new URL(req.url).searchParams.get('conversationId')
  if (conversationId) {
    const { data: conversation } = await adminClient.from('conversations').select('id,participant_1,participant_2').eq('id', conversationId).maybeSingle()
    if (!conversation || ![conversation.participant_1, conversation.participant_2].includes(admin.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const otherId = conversation.participant_1 === admin.id ? conversation.participant_2 : conversation.participant_1
    const [{ data: messages, error }, { data: profile }] = await Promise.all([
      adminClient.from('messages').select('id,conversation_id,sender_id,content,created_at,read').eq('conversation_id', conversationId).order('created_at'),
      adminClient.from('profiles').select('id,display_name,avatar_url').eq('id', otherId).maybeSingle(),
    ])
    if (error) return NextResponse.json({ error: 'Messages query failed' }, { status: 500 })
    await adminClient.from('messages').update({ read: true }).eq('conversation_id', conversationId).neq('sender_id', admin.id).eq('read', false)
    return NextResponse.json({ conversation, profile, messages: messages ?? [] })
  }

  const { data: conversations, error } = await adminClient.from('conversations').select('id,participant_1,participant_2,created_at').or(`participant_1.eq.${admin.id},participant_2.eq.${admin.id}`).order('created_at', { ascending: false }).limit(500)
  if (error) return NextResponse.json({ error: 'Support query failed' }, { status: 500 })
  const rows = conversations ?? []
  const ids = rows.map(row => row.id)
  const otherIds = rows.map(row => row.participant_1 === admin.id ? row.participant_2 : row.participant_1)
  const [{ data: profiles }, { data: messages }] = await Promise.all([
    otherIds.length ? adminClient.from('profiles').select('id,display_name,avatar_url').in('id', otherIds) : Promise.resolve({ data: [] }),
    ids.length ? adminClient.from('messages').select('id,conversation_id,sender_id,content,created_at,read').in('conversation_id', ids).order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
  ])
  const profileMap = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]))
  const messageMap = new Map<string, any>()
  const unread = new Map<string, number>()
  for (const message of messages ?? []) {
    if (!messageMap.has(message.conversation_id)) messageMap.set(message.conversation_id, message)
    if (message.sender_id !== admin.id && !message.read) unread.set(message.conversation_id, (unread.get(message.conversation_id) ?? 0) + 1)
  }
  const data = rows.map(row => {
    const otherId = row.participant_1 === admin.id ? row.participant_2 : row.participant_1
    return { ...row, profile: profileMap.get(otherId) ?? null, lastMessage: messageMap.get(row.id) ?? null, unread: unread.get(row.id) ?? 0 }
  }).filter(row => row.lastMessage).sort((a, b) => new Date(b.lastMessage.created_at).getTime() - new Date(a.lastMessage.created_at).getTime())
  return NextResponse.json({ data })
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req)
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { conversationId, content } = await req.json().catch(() => ({}))
  if (typeof conversationId !== 'string' || typeof content !== 'string' || !content.trim()) return NextResponse.json({ error: 'Invalid message' }, { status: 400 })
  const { data: conversation } = await adminClient.from('conversations').select('participant_1,participant_2').eq('id', conversationId).maybeSingle()
  if (!conversation || ![conversation.participant_1, conversation.participant_2].includes(admin.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data, error } = await adminClient.from('messages').insert({ conversation_id: conversationId, sender_id: admin.id, content: content.trim().slice(0, 4000), message_type: 'text' }).select('id,conversation_id,sender_id,content,created_at,read').single()
  if (error) return NextResponse.json({ error: 'Could not send message' }, { status: 500 })
  return NextResponse.json({ data })
}
