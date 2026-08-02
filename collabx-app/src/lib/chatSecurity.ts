import { supabase } from '@/lib/supabase'

export async function getOrCreateConversation(otherUserId: string, isGhost = false) {
  return (supabase as any).rpc('get_or_create_conversation', {
    p_other_id: otherUserId,
    p_is_ghost: isGhost,
  })
}

export async function sendChatMessage(conversationId: string, content: string, payload: Record<string, unknown> | null = null) {
  return (supabase as any).rpc('send_chat_message', {
    p_conversation_id: conversationId,
    p_content: content,
    p_payload: payload,
  })
}
