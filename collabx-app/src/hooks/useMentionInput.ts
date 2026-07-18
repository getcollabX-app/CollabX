'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '@/lib/supabase'

export type MentionProfile = {
  id: string
  display_name: string | null
  avatar_url: string | null
}

export type UseMentionInputReturn = {
  text: string
  setText: (v: string) => void
  cursorPos: number
  onSelect: (e: React.SyntheticEvent<HTMLTextAreaElement>) => void
  mentionQuery: string | null
  mentionResults: MentionProfile[]
  insertMention: (profile: MentionProfile) => void
  pendingMentionIds: string[]
  clearInput: () => void
  prependMention: (profile: MentionProfile) => void
}

// Shared hook for @mention detection and autocomplete in any text input.
// Used by CommentSheet; designed to also serve story/reel caption inputs.
export function useMentionInput(currentUserId: string | undefined): UseMentionInputReturn {
  const [text, setText] = useState('')
  const [cursorPos, setCursorPos] = useState(0)
  const [mentionResults, setMentionResults] = useState<MentionProfile[]>([])
  const [pendingMentionIds, setPendingMentionIds] = useState<string[]>([])
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Extract @query at cursor — the word immediately after the last "@" before cursor
  const mentionQuery: string | null = (() => {
    const before = text.slice(0, cursorPos)
    const m = /@([\w]*)$/.exec(before)
    return m ? m[1] : null
  })()

  useEffect(() => {
    if (mentionQuery === null) { setMentionResults([]); return }
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      if (!currentUserId) return
      // Search roster first (profiles the user follows), then fall back to all profiles
      const q = mentionQuery.trim()
      const filter = q ? `display_name.ilike.%${q}%` : undefined
      const { data } = await (supabase as any)
        .from('profiles')
        .select('id, display_name, avatar_url')
        .ilike('display_name', `%${q}%`)
        .neq('id', currentUserId)
        .limit(8)
      setMentionResults((data as MentionProfile[] | null) ?? [])
    }, 250)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [mentionQuery, currentUserId])

  const insertMention = useCallback((profile: MentionProfile) => {
    const name = profile.display_name ?? 'user'
    const before = text.slice(0, cursorPos)
    const after = text.slice(cursorPos)
    const replaced = before.replace(/@[\w]*$/, `@${name} `)
    const newText = replaced + after
    setText(newText)
    setCursorPos(replaced.length)
    setPendingMentionIds(prev =>
      prev.includes(profile.id) ? prev : [...prev, profile.id],
    )
    setMentionResults([])
  }, [text, cursorPos])

  // Prepend a @mention to the input (used by Reply button)
  const prependMention = useCallback((profile: MentionProfile) => {
    const name = profile.display_name ?? 'user'
    const prefix = `@${name} `
    setText(prefix)
    setCursorPos(prefix.length)
    setPendingMentionIds(prev =>
      prev.includes(profile.id) ? prev : [...prev, profile.id],
    )
  }, [])

  const onSelect = useCallback((e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? 0)
  }, [])

  const clearInput = useCallback(() => {
    setText('')
    setCursorPos(0)
    setPendingMentionIds([])
    setMentionResults([])
  }, [])

  return {
    text, setText, cursorPos, onSelect,
    mentionQuery, mentionResults,
    insertMention, prependMention,
    pendingMentionIds, clearInput,
  }
}
