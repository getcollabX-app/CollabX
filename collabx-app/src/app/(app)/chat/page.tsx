'use client'

import { useEffect, useState, useRef, useCallback, Suspense, useMemo, Fragment } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase, getClientGeneration, consumeThawReplay } from '@/lib/supabase'
import { qt } from '@/lib/queryWithTimeout'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { getTier, getTierColor, getTierTextColor } from '@/lib/tiers'
import { returnTimer } from '@/lib/returnTimer' // TEMP TIMING
import StoryViewer from '@/components/StoryViewer'
import type { Story } from '@/components/StoryViewer'
import PushNudge from '@/components/PushNudge'

type CreatorInboxTab = 'booked' | 'subscribed' | 'general'
type StoryState = 'unviewed' | 'viewed' | 'none'

interface RosterCreator {
  creator_id: string
  display_name: string | null
  avatar_url: string | null
  storyState: StoryState
}

function formatMsgTime(iso: string): string {
  const d = new Date(iso)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diffDays = Math.round((todayDay.getTime() - msgDay.getTime()) / 86400000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return d.toLocaleDateString('en-US', { weekday: 'long' })
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const STORY_ORDER: Record<StoryState, number> = { unviewed: 0, none: 1, viewed: 2 }
const GHOST = '#9B6FE8'
const INBOX_TABS: { key: CreatorInboxTab; label: string }[] = [
  { key: 'booked', label: 'Booked' },
  { key: 'subscribed', label: 'Subscribed' },
  { key: 'general', label: 'General' },
]

function MessagesPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [conversations, setConversations] = useState<any[]>([])
  const [selectedConv, setSelectedConv] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [ghostMode, setGhostMode] = useState(false)
  const [ghostChannel, setGhostChannel] = useState<RealtimeChannel | null>(null)
  const [loadingConvs, setLoadingConvs] = useState(() => {
    try {
      const cached = localStorage.getItem('cx_chat_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000 && Array.isArray(parsed.conversations) && parsed.conversations.length > 0) return false
      }
    } catch {}
    return true
  })
  const [fetchError, setFetchError] = useState(false)
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list')
  const [showTyping, setShowTyping] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const [bookerIds, setBookerIds] = useState<Set<string>>(new Set())
  const [subscriberIds, setSubscriberIds] = useState<Set<string>>(new Set())
  const [inboxTab, setInboxTab] = useState<CreatorInboxTab>('general')

  const [rosterCreators, setRosterCreators] = useState<RosterCreator[]>(() => {
    try {
      const cached = localStorage.getItem('cx_chat_cache')
      if (cached) {
        const p = JSON.parse(cached)
        if (Date.now() - p.savedAt < 10 * 60 * 1000 && Array.isArray(p.rosterCreators) && p.rosterCreators.length > 0) {
          return p.rosterCreators as RosterCreator[]
        }
      }
    } catch {}
    return []
  })
  const rosterCreatorIdsRef = useRef(new Set<string>())
  const hasHydratedFromCacheRef = useRef(false)
  const chatLastFetchRef = useRef(Date.now())
  const channelStateRef = useRef<string>('initial') // TEMP TIMING
  // Updated each render so visibility effect always calls the latest closures
  const fetchConversationsCbRef = useRef<() => void>(() => {})
  const fetchRosterStoriesCbRef = useRef<() => void>(() => {})
  const [loadingStories, setLoadingStories] = useState(() => {
    try {
      const cached = localStorage.getItem('cx_chat_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000 && Array.isArray(parsed.rosterCreators) && parsed.rosterCreators.length > 0) return false
      }
    } catch {}
    return true
  })
  const [viewedInSession, setViewedInSession] = useState<Set<string>>(new Set())
  const [creatorStories, setCreatorStories] = useState<Record<string, Story[]>>({})
  const [storyViewerData, setStoryViewerData] = useState<{ stories: Story[]; name: string; avatar: string | null; creatorId: string } | null>(null)

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  const [toast, setToast] = useState<string | null>(null)

  const [swipedConvId, setSwipedConvId] = useState<string | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const touchStartXRef = useRef<number>(0)
  const touchSwipingIdRef = useRef<string | null>(null)

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  const showToastMsg = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }

  const handleDeleteConversation = async (convId: string) => {
    setDeleteConfirmId(null)
    setSwipedConvId(null)
    await supabase.from('messages').delete().eq('conversation_id', convId)
    await supabase.from('conversations').delete().eq('id', convId)
    setConversations(prev => prev.filter((c: any) => c.id !== convId))
    try {
      const raw = localStorage.getItem('cx_chat_cache')
      if (raw) {
        const cache = JSON.parse(raw)
        if (Array.isArray(cache.conversations)) {
          cache.conversations = cache.conversations.filter((c: any) => c.id !== convId)
          localStorage.setItem('cx_chat_cache', JSON.stringify(cache))
        }
      }
    } catch {}
    if (selectedConv?.id === convId) { setSelectedConv(null); setMobileView('list') }
  }

  useEffect(() => { returnTimer.mark('nav-mount', { page: 'chat' }) }, []) // TEMP TIMING

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  useEffect(() => {
    try {
      const cached = localStorage.getItem('cx_chat_cache')
      if (cached) {
        const p = JSON.parse(cached)
        const ageMs = Date.now() - p.savedAt
        if (ageMs < 10 * 60 * 1000) {
          if (Array.isArray(p.conversations) && p.conversations.length > 0) {
            setConversations(p.conversations)
            setLoadingConvs(false)
          }
          if (Array.isArray(p.rosterCreators) && p.rosterCreators.length > 0) {
            setRosterCreators(p.rosterCreators)
            setLoadingStories(false)
          }
          hasHydratedFromCacheRef.current = true
        }
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (!user) return
    chatLastFetchRef.current = Date.now()
    fetchConversations()
    fetchRosterStories()
    const subscribe = () => supabase
      .channel('new-conversations')
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'conversations',
        filter: `participant_1=eq.${user.id}`,
      }, () => { fetchConversations() })
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'conversations',
        filter: `participant_2=eq.${user.id}`,
      }, () => { fetchConversations() })
      .subscribe()
    let ch = subscribe(), chGen = getClientGeneration()
    const onReconnect = () => {
      channelStateRef.current = chGen !== getClientGeneration() ? 'discarded' : 'reused' // TEMP TIMING
      if (chGen === getClientGeneration()) supabase.removeChannel(ch)
      ch = subscribe(); chGen = getClientGeneration()
    }
    window.addEventListener('cx-realtime-reconnected', onReconnect)
    return () => {
      window.removeEventListener('cx-realtime-reconnected', onReconnect)
      if (chGen === getClientGeneration()) supabase.removeChannel(ch)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!selectedConv || ghostMode) return
    fetchMessages(selectedConv.id)
    const subscribe = () => supabase
      .channel(`messages:${selectedConv.id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'messages',
        filter: `conversation_id=eq.${selectedConv.id}`,
      }, payload => {
        setMessages(prev => {
          if (prev.some((m: any) => m.id === payload.new.id)) return prev
          return [...prev, payload.new]
        })
      })
      .subscribe()
    let ch = subscribe(), chGen = getClientGeneration()
    const onReconnect = () => {
      channelStateRef.current = chGen !== getClientGeneration() ? 'discarded' : 'reused' // TEMP TIMING
      if (chGen === getClientGeneration()) supabase.removeChannel(ch)
      ch = subscribe(); chGen = getClientGeneration()
    }
    window.addEventListener('cx-realtime-reconnected', onReconnect)
    return () => {
      window.removeEventListener('cx-realtime-reconnected', onReconnect)
      if (chGen === getClientGeneration()) supabase.removeChannel(ch)
    }
  }, [selectedConv, ghostMode])

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 100)
    } else {
      setSearchQuery('')
    }
  }, [searchOpen])

  useEffect(() => {
    rosterCreatorIdsRef.current = new Set(rosterCreators.map(rc => rc.creator_id))
  }, [rosterCreators])

  useEffect(() => {
    if (!user) return
    const subscribe = () => supabase
      .channel('roster-stories')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'stories',
      }, (payload) => {
        const newStory = payload.new as any
        if (rosterCreatorIdsRef.current.has(newStory.creator_id)) {
          setCreatorStories(prev => ({
            ...prev,
            [newStory.creator_id]: [...(prev[newStory.creator_id] ?? []), newStory],
          }))
        }
      })
      .subscribe()
    let ch = subscribe(), chGen = getClientGeneration()
    const onReconnect = () => {
      channelStateRef.current = chGen !== getClientGeneration() ? 'discarded' : 'reused' // TEMP TIMING
      if (chGen === getClientGeneration()) supabase.removeChannel(ch)
      ch = subscribe(); chGen = getClientGeneration()
    }
    window.addEventListener('cx-realtime-reconnected', onReconnect)
    return () => {
      window.removeEventListener('cx-realtime-reconnected', onReconnect)
      if (chGen === getClientGeneration()) supabase.removeChannel(ch)
    }
  }, [user?.id])

  const fetchRosterStories = async () => {
    if (!user) return
    try {
      const { data: rosterRaw } = await qt(supabase
        .from('roster')
        .select('creator_id, creator:profiles!creator_id(id, display_name, avatar_url)')
        .eq('fan_id', user.id)
        .in('status', ['trial', 'subscribed']), 'chat.roster')

      const rosterData = rosterRaw as any[] | null
      if (!rosterData || rosterData.length === 0) {
        // Guard: don't clear existing roster when refetch returns empty (possible stale token)
        if (rosterCreators.length === 0) setRosterCreators([])
        else console.warn('[Chat] fetchRosterStories returned empty on refetch — possible stale token, keeping existing')
        return
      }

      const creatorIds = rosterData.map((r: any) => r.creator_id)
      const now = new Date().toISOString()

      const { data: storiesRaw } = await qt((supabase as any)
        .from('stories')
        .select('id, creator_id, media_url, media_type, caption, created_at, expires_at')
        .in('creator_id', creatorIds)
        .gt('expires_at', now)
        .eq('is_archived', false), 'chat.stories') as any

      type StoryRow = Story & { creator_id: string }
      const storiesData = storiesRaw as StoryRow[] | null
      const storyIds = storiesData?.map((s: StoryRow) => s.id) ?? []

      let viewedStoryIds = new Set<string>()
      if (storyIds.length > 0) {
        const { data: viewsRaw } = await qt((supabase as any)
          .from('story_views')
          .select('story_id')
          .eq('viewer_id', user.id)
          .in('story_id', storyIds), 'chat.story-views') as any
        viewedStoryIds = new Set((viewsRaw as { story_id: string }[] | null)?.map(v => v.story_id) ?? [])
      }

      const creatorStoriesMap: Record<string, Story[]> = {}
      for (const s of storiesData ?? []) {
        const { creator_id: cid, ...storyFields } = s
        if (!creatorStoriesMap[cid]) creatorStoriesMap[cid] = []
        creatorStoriesMap[cid].push(storyFields as Story)
      }
      setCreatorStories(creatorStoriesMap)

      const creators: RosterCreator[] = rosterData.map((r: any) => {
        const cProf = r.creator as any
        const myStoryIds: string[] = (creatorStoriesMap[r.creator_id] ?? []).map((s: Story) => s.id)
        let storyState: StoryState = 'none'
        if (myStoryIds.length > 0) {
          storyState = myStoryIds.every(id => viewedStoryIds.has(id)) ? 'viewed' : 'unviewed'
        }
        return {
          creator_id: r.creator_id,
          display_name: cProf?.display_name ?? null,
          avatar_url: cProf?.avatar_url ?? null,
          storyState,
        }
      })

      creators.sort((a, b) => STORY_ORDER[a.storyState] - STORY_ORDER[b.storyState])
      setRosterCreators(creators)
      if (creators.length > 0) {
        try {
          const existingRaw = localStorage.getItem('cx_chat_cache')
          const existing = existingRaw ? JSON.parse(existingRaw) : {}
          localStorage.setItem('cx_chat_cache', JSON.stringify({ ...existing, rosterCreators: creators, savedAt: Date.now() }))
        } catch {}
      }
    } catch (e) {
      console.warn('[Chat] fetchRosterStories timed out or failed — keeping existing content:', e)
    } finally {
      setLoadingStories(false)
    }
  }

  const getEffectiveState = (rc: RosterCreator): StoryState => {
    if (rc.storyState === 'unviewed' && viewedInSession.has(rc.creator_id)) return 'viewed'
    return rc.storyState
  }

  const openConversation = (conv: any) => {
    setSelectedConv(conv)
    setMobileView('chat')
  }

  const findOrCreateConversation = async (creatorId: string, allConvs: any[]) => {
    if (!user) return
    const existing = allConvs.find(c => c.participant_1 === creatorId || c.participant_2 === creatorId)
    if (existing) { openConversation(existing); return }
    // DB pre-check with both orderings before inserting — prevents duplicate rows
    // when allConvs was stale or the other user created the conversation first
    const { data: dbCheck } = await supabase
      .from('conversations')
      .select('*')
      .or(`and(participant_1.eq.${user.id},participant_2.eq.${creatorId}),and(participant_1.eq.${creatorId},participant_2.eq.${user.id})`)
      .limit(1)
      .maybeSingle()
    if (dbCheck) {
      const { data: otherProfile } = await supabase
        .from('profiles').select('id, display_name, user_type, avatar_url, lifetime_spend').eq('id', creatorId).single()
      openConversation({ ...dbCheck, otherProfile })
      return
    }
    const { data: newConv } = await supabase
      .from('conversations')
      .insert({ participant_1: user.id, participant_2: creatorId })
      .select().single()
    if (newConv) {
      const { data: otherProfile } = await supabase
        .from('profiles').select('id, display_name, user_type, avatar_url, lifetime_spend').eq('id', creatorId).single()
      const enriched = { ...newConv, otherProfile }
      setConversations(prev => [enriched, ...prev])
      openConversation(enriched)
    }
  }

  const fetchConversations = async () => {
    if (!user) return
    try {
      const { data: convData, error: convErr } = await qt(supabase
        .from('conversations')
        .select('*')
        .or(`participant_1.eq.${user.id},participant_2.eq.${user.id}`)
        .order('created_at', { ascending: false }), 'chat.convs')

      if (convErr) { setFetchError(true); setLoadingConvs(false); return }
      if (!convData) { setLoadingConvs(false); return }

      const enriched = await Promise.all(convData.map(async (conv) => {
        const otherId = conv.participant_1 === user.id ? conv.participant_2 : conv.participant_1
        const { data: p } = await qt(supabase
          .from('profiles').select('id, display_name, user_type, avatar_url, lifetime_spend').eq('id', otherId).single(), 'chat.profile')
        return { ...conv, otherProfile: p }
      }))

      // Guard: don't overwrite non-empty conversations with an empty refetch result
      // (empty after hydration = likely stale token, RLS returned nothing)
      if (enriched.length === 0 && hasHydratedFromCacheRef.current) {
        console.warn('[Chat] fetchConversations returned empty on refetch — possible stale token, keeping existing')
      } else {
        setConversations(enriched)
        if (enriched.length > 0) {
          try {
            const existingRaw = localStorage.getItem('cx_chat_cache')
            const existing = existingRaw ? JSON.parse(existingRaw) : {}
            localStorage.setItem('cx_chat_cache', JSON.stringify({ ...existing, conversations: enriched, savedAt: Date.now() }))
          } catch {}
        }
      }

      const convId = searchParams.get('conv')
      if (convId) {
        const match = enriched.find(c => c.id === convId)
        if (match) { openConversation(match); return }
      }

      const creatorId = searchParams.get('creator')
      if (creatorId) { await findOrCreateConversation(creatorId, enriched); return }

      if (profile?.user_type === 'creator' || profile?.user_type === 'verified_creator') {
        const [{ data: bookings }, { data: rosterRows }] = await Promise.all([
          supabase.from('bookings').select('booker_id').eq('creator_id', user.id).neq('status', 'cancelled'),
          supabase.from('roster').select('fan_id').eq('creator_id', user.id).eq('status', 'subscribed'),
        ])
        setBookerIds(new Set(bookings?.map((b: any) => b.booker_id) ?? []))
        setSubscriberIds(new Set(rosterRows?.map((r: any) => r.fan_id) ?? []))
      }
    } catch (e) {
      console.warn('[Chat] fetchConversations timed out or failed:', e)
    } finally {
      setLoadingConvs(false)
      returnTimer.mark('nav-refetch-done', { page: 'chat', gen: getClientGeneration(), channelState: channelStateRef.current }) // TEMP TIMING
    }
  }

  const fetchMessages = async (convId: string) => {
    const { data } = await supabase
      .from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true })
    if (data) setMessages(data)
  }

  // Keep callback refs current every render so the visibility effect always calls
  // the latest closures (which capture the current user/profile/state).
  fetchConversationsCbRef.current = fetchConversations
  fetchRosterStoriesCbRef.current = fetchRosterStories

  // ── Visibility-return refetch: sequenced after auth recovery via cx-session-recovered.
  // A 4s fallback fires if the auth handler fails (qt() protects the queries).
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    const fallbackTimer = { current: null as ReturnType<typeof setTimeout> | null }
    const fetchTriggered = { current: false }

    const runFetch = () => {
      chatLastFetchRef.current = Date.now()
      fetchConversationsCbRef.current()
      fetchRosterStoriesCbRef.current()
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
        return
      }
      fetchTriggered.current = false
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
      fallbackTimer.current = setTimeout(() => {
        if (!fetchTriggered.current && Date.now() - chatLastFetchRef.current > 60000) {
          fetchTriggered.current = true
          runFetch()
        }
      }, 4000)
    }

    const onSessionRecovered = () => {
      if (fetchTriggered.current) return
      if (!consumeThawReplay() && Date.now() - chatLastFetchRef.current < 60000) return
      fetchTriggered.current = true
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
      returnTimer.mark('nav-refetch-start', { page: 'chat', gen: getClientGeneration() }) // TEMP TIMING
      runFetch()
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('cx-session-recovered', onSessionRecovered)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('cx-session-recovered', onSessionRecovered)
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
    }
  }, [])

  const filteredConversations = useMemo(() => {
    if (!isCreator) return conversations
    const otherId = (conv: any) => conv.otherProfile?.id
    if (inboxTab === 'booked') return conversations.filter(c => bookerIds.has(otherId(c)))
    if (inboxTab === 'subscribed') return conversations.filter(c => subscriberIds.has(otherId(c)))
    return conversations.filter(c => !bookerIds.has(otherId(c)) && !subscriberIds.has(otherId(c)))
  }, [conversations, inboxTab, isCreator, bookerIds, subscriberIds])

  const displayConversations = useMemo(() => {
    if (!searchQuery) return filteredConversations
    const q = searchQuery.toLowerCase()
    return filteredConversations.filter(c => c.otherProfile?.display_name?.toLowerCase().includes(q))
  }, [filteredConversations, searchQuery])

  const startGhostSession = useCallback(() => {
    if (!selectedConv || !user) return
    setMessages([])
    setGhostMode(true)
    const ch = supabase.channel(`ghost:${selectedConv.id}`, { config: { broadcast: { self: false } } })
    ch.on('broadcast', { event: 'ghost_message' }, ({ payload }) => {
      setMessages(prev => [...prev, { id: payload.id, sender_id: payload.sender_id, content: payload.content, is_ghost: true, created_at: payload.created_at }])
    })
    ch.on('broadcast', { event: 'ghost_end' }, () => {
      setMessages([]); setGhostMode(false); setGhostChannel(null); ch.unsubscribe()
    })
    ch.subscribe()
    setGhostChannel(ch)
  }, [selectedConv, user])

  const endGhostSession = useCallback(async () => {
    if (!ghostChannel) return
    await ghostChannel.send({ type: 'broadcast', event: 'ghost_end', payload: {} })
    ghostChannel.unsubscribe()
    setGhostChannel(null); setGhostMode(false); setMessages([])
  }, [ghostChannel])

  const sendMessage = async () => {
    if (!newMessage.trim() || !selectedConv || !user) return
    const content = newMessage.trim()

    if (ghostMode && ghostChannel) {
      setNewMessage('')
      const payload = { id: `ghost-${Date.now()}`, sender_id: user.id, content, created_at: new Date().toISOString() }
      setMessages(prev => [...prev, { ...payload, is_ghost: true }])
      await ghostChannel.send({ type: 'broadcast', event: 'ghost_message', payload })
      return
    }

    // No phantom bubble — append only on confirmed DB insert
    const { data, error: sendErr } = await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id, content, is_ghost: false,
    }).select().single()
    if (data) {
      setNewMessage('')
      setMessages(prev => [...prev, data])
      const recipientId = selectedConv.participant_1 === user.id ? selectedConv.participant_2 : selectedConv.participant_1
      fetch('/api/notify/message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipientId, senderName: profile?.display_name ?? null, messagePreview: content.slice(0, 50) }) }).catch(() => {})
    } else if (sendErr) {
      // Text stays in input so the user can retry without retyping
      showToastMsg('Message failed to send — tap to retry')
    }
  }

  const retryMessage = async (msg: any) => {
    if (!selectedConv || !user) return
    setMessages(prev => prev.map((m: any) => m.id === msg.id ? { ...m, failed: false } : m))
    const { data, error: sendErr } = await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id, content: msg.content, is_ghost: false,
    }).select().single()
    if (data) setMessages(prev => prev.map((m: any) => m.id === msg.id ? data : m))
    else if (sendErr) setMessages(prev => prev.map((m: any) => m.id === msg.id ? { ...m, failed: true } : m))
  }

  const handleStoryReplyTap = async (msg: any) => {
    const storyId = msg.payload?.story_id
    const reelId = msg.payload?.reel_id
    const creatorId = selectedConv?.participant_1 === user?.id
      ? selectedConv?.participant_2
      : selectedConv?.participant_1
    if (reelId) { router.push('/feed'); return }
    if (!storyId || !creatorId) { if (creatorId) router.push(`/profile/${creatorId}`); return }
    const { data: story } = await supabase
      .from('stories')
      .select('id, media_url, media_type, caption, created_at, expires_at')
      .eq('id', storyId)
      .maybeSingle()
    if (story && new Date((story as any).expires_at) > new Date()) {
      setStoryViewerData({
        stories: [story as Story],
        name: selectedConv?.otherProfile?.display_name ?? '?',
        avatar: selectedConv?.otherProfile?.avatar_url ?? null,
        creatorId,
      })
    } else {
      router.push(`/profile/${creatorId}`)
    }
  }

  const selectConversation = (conv: any) => {
    if (ghostMode) endGhostSession()
    setSelectedConv(conv)
    setMessages([])
    setGhostMode(false)
    setMobileView('chat')
    setShowTyping(true)
    setTimeout(() => setShowTyping(false), 2200)
  }

  const backToList = () => {
    if (ghostMode) endGhostSession()
    setMobileView('list')
  }

  if (loading) return <AuthLoadingScreen />

  const searchBarHeight = 53
  const topBarH = 48
  const storyRowH = 100
  const fixedH = topBarH + storyRowH
  const contentPaddingTop = searchOpen ? fixedH + searchBarHeight : fixedH

  return (
    <div style={{ minHeight: '100%', background: 'var(--bg)', position: 'relative' }}>

      {/* Fixed top bar */}
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
        height: `${topBarH}px`, background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', paddingLeft: '20px',
      }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>
          Chat
        </span>
      </div>

      {/* Fixed story circles row */}
      <div
        className="story-row"
        style={{
          position: 'fixed', top: `${topBarH}px`, left: 0, right: 0, zIndex: 49,
          height: `${storyRowH}px`, background: 'var(--bg)', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center',
          overflowX: 'auto', overflowY: 'hidden',
          paddingLeft: '8px', paddingRight: '8px',
        }}
      >
        {loadingStories ? (
          [...Array(4)].map((_, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', padding: '0 8px', flexShrink: 0 }}>
              <div className="skeleton" style={{ width: '70px', height: '70px', borderRadius: '50%' }} />
              <div className="skeleton" style={{ width: '46px', height: '10px', borderRadius: '4px' }} />
            </div>
          ))
        ) : rosterCreators.length === 0 ? (
          <div style={{ paddingLeft: '8px', display: 'flex', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
              Add creators to your roster to see stories
            </span>
          </div>
        ) : (
          rosterCreators.map(rc => {
            const effectiveState = getEffectiveState(rc)
            const hasStories = rc.storyState !== 'none'
            const isViewed = effectiveState === 'viewed'
            return (
              <button
                key={rc.creator_id}
                onClick={() => {
                  if (hasStories) {
                    const stories = creatorStories[rc.creator_id] ?? []
                    if (stories.length > 0) {
                      setStoryViewerData({ stories, name: rc.display_name ?? '?', avatar: rc.avatar_url, creatorId: rc.creator_id })
                    }
                  } else {
                    router.push(`/profile/${rc.creator_id}`)
                  }
                }}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px',
                  background: 'none', border: 'none', cursor: 'pointer', padding: '0 8px',
                  opacity: isViewed ? 0.45 : 1, flexShrink: 0,
                }}
              >
                <div style={{
                  width: '70px', height: '70px', borderRadius: '50%',
                  padding: hasStories ? '3px' : '0',
                  background: hasStories
                    ? (isViewed ? '#9CA3AF' : 'linear-gradient(135deg, #9B5CF6, #C084FC)')
                    : 'transparent',
                  border: !hasStories ? '1px solid var(--border)' : 'none',
                  boxSizing: 'border-box', flexShrink: 0,
                }}>
                  <div style={{
                    width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden',
                    background: 'var(--card)',
                    border: hasStories ? '2px solid var(--bg)' : 'none',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxSizing: 'border-box',
                  }}>
                    {rc.avatar_url ? (
                      <img src={rc.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '22px', fontWeight: 300, color: 'var(--text-muted)' }}>
                        {rc.display_name?.[0]?.toUpperCase() ?? '?'}
                      </span>
                    )}
                  </div>
                </div>
                <span style={{
                  fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif',
                  maxWidth: '70px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {rc.display_name ?? '?'}
                </span>
              </button>
            )
          })
        )}
      </div>

      {/* Fixed search bar */}
      {searchOpen && (
        <div style={{
          position: 'fixed', top: `${fixedH}px`, left: 0, right: 0, zIndex: 48,
          background: 'var(--bg)', borderBottom: '1px solid var(--border)',
          padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          <div style={{
            flex: 1, display: 'flex', alignItems: 'center', gap: '8px',
            background: 'var(--card)', border: '1px solid var(--border)',
            borderRadius: '10px', padding: '8px 12px',
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif' }}
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 0, display: 'flex', alignItems: 'center' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            )}
          </div>
          <button
            onClick={() => setSearchOpen(false)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', padding: '4px', flexShrink: 0 }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Scrollable content */}
      <div style={{ paddingTop: `${contentPaddingTop}px`, paddingBottom: 'calc(var(--bottom-nav-h, 80px) + 20px)' }}>

        {/* Creator inbox tabs */}
        {isCreator && (
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
            {INBOX_TABS.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setInboxTab(key)}
                style={{
                  flex: 1, padding: '9px 4px', border: 'none', cursor: 'pointer',
                  background: 'transparent',
                  color: inboxTab === key ? 'var(--text)' : 'var(--text-muted)',
                  fontFamily: 'Space Grotesk, sans-serif',
                  fontWeight: inboxTab === key ? 500 : 400,
                  fontSize: '11px', letterSpacing: '0.3px',
                  borderBottom: inboxTab === key ? '2px solid var(--teal)' : '2px solid transparent',
                  transition: 'all 0.15s',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {user && <PushNudge userId={user.id} copy="Never miss a message — turn on notifications" />}

        {/* Conversations list */}
        {fetchError ? (
          <div style={{ textAlign: 'center', padding: '60px 24px' }}>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
            <button
              onClick={() => { setFetchError(false); fetchConversations() }}
              style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', display: 'block', margin: '0 auto 12px', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Retry
            </button>
            <button onClick={() => router.push('/discover')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>
              ← Back to Discover
            </button>
          </div>
        ) : loadingConvs ? (
          <div style={{ padding: '8px 0' }}>
            {[...Array(5)].map((_, i) => (
              <div key={i} style={{ display: 'flex', gap: '14px', alignItems: 'center', padding: '12px 20px', borderBottom: '1px solid var(--border)' }}>
                <div className="skeleton" style={{ width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div className="skeleton" style={{ height: '13px', width: '55%', marginBottom: '7px', borderRadius: '4px' }} />
                  <div className="skeleton" style={{ height: '11px', width: '35%', borderRadius: '4px' }} />
                </div>
              </div>
            ))}
          </div>
        ) : displayConversations.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 24px' }}>
            {searchQuery ? (
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>
                No results for &ldquo;{searchQuery}&rdquo;
              </p>
            ) : conversations.length === 0 ? (
              <>
                <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>No messages yet</p>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '24px' }}>
                  {isCreator ? 'Conversations appear here once fans message you' : 'Add creators to your Roster to start chatting'}
                </p>
                {!isCreator && (
                  <button onClick={() => router.push('/discover')} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, cursor: 'pointer' }}>
                    Discover Creators
                  </button>
                )}
              </>
            ) : (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                {isCreator && inboxTab !== 'general' ? `No ${inboxTab} conversations` : 'No conversations in this tab'}
              </p>
            )}
          </div>
        ) : (
          displayConversations.map(conv => {
            const other = conv.otherProfile
            const isBooked = isCreator && bookerIds.has(other?.id)
            const isSub = isCreator && subscriberIds.has(other?.id)
            const fanTier = isCreator ? getTier((other as any)?.lifetime_spend ?? 0) : 'Member'
            const isSwiped = swipedConvId === conv.id
            return (
              <div key={conv.id} style={{ position: 'relative', overflow: 'hidden' }}>
                {/* Delete button revealed on swipe */}
                <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '80px', background: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 0 }}>
                  <button
                    onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(conv.id) }}
                    style={{ background: 'none', border: 'none', color: '#fff', fontSize: '11px', fontFamily: 'Space Grotesk, sans-serif', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                    </svg>
                    Delete
                  </button>
                </div>
                {/* Row content */}
                <div
                  style={{
                    display: 'flex', alignItems: 'center', gap: '14px',
                    padding: '14px 20px', cursor: 'pointer',
                    borderBottom: '1px solid var(--border)', background: 'var(--bg)',
                    transform: isSwiped ? 'translateX(-80px)' : 'translateX(0)',
                    transition: 'transform 0.2s',
                    position: 'relative', zIndex: 1,
                  }}
                  onClick={() => {
                    if (swipedConvId) { setSwipedConvId(null); return }
                    selectConversation(conv)
                  }}
                  onTouchStart={(e) => {
                    touchStartXRef.current = e.touches[0].clientX
                    touchSwipingIdRef.current = conv.id
                    if (swipedConvId && swipedConvId !== conv.id) setSwipedConvId(null)
                  }}
                  onTouchMove={(e) => {
                    if (touchSwipingIdRef.current !== conv.id) return
                    const dx = e.touches[0].clientX - touchStartXRef.current
                    const base = isSwiped ? -80 : 0
                    const clamped = Math.max(-80, Math.min(0, base + dx))
                    const el = e.currentTarget as HTMLDivElement
                    el.style.transform = `translateX(${clamped}px)`
                    el.style.transition = 'none'
                  }}
                  onTouchEnd={(e) => {
                    if (touchSwipingIdRef.current !== conv.id) return
                    const dx = e.changedTouches[0].clientX - touchStartXRef.current
                    const el = e.currentTarget as HTMLDivElement
                    el.style.transition = 'transform 0.2s'
                    if (dx < -40) {
                      setSwipedConvId(conv.id)
                      el.style.transform = 'translateX(-80px)'
                    } else if (dx > 20 && isSwiped) {
                      setSwipedConvId(null)
                      el.style.transform = 'translateX(0)'
                    } else if (isSwiped) {
                      el.style.transform = 'translateX(-80px)'
                    } else {
                      el.style.transform = 'translateX(0)'
                    }
                    touchSwipingIdRef.current = null
                  }}
                >
                  <div style={{
                    width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0,
                    background: other?.avatar_url ? 'transparent' : 'var(--card)',
                    border: other?.avatar_url ? 'none' : '1px solid var(--border)',
                    overflow: 'hidden',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', fontWeight: 300,
                    color: 'var(--text-muted)',
                  }}>
                    {other?.avatar_url ? (
                      <img src={other.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      other?.display_name?.[0]?.toUpperCase() ?? '?'
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '15px', fontWeight: 400, color: 'var(--text)', fontFamily: 'Georgia, serif', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '160px' }}>
                        {other?.display_name ?? 'Unknown'}
                      </span>
                      {isBooked && (
                        <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0 }}>BOOKED</span>
                      )}
                      {isSub && !isBooked && (
                        <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(155,111,232,0.1)', color: '#9B6FE8', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0 }}>SUB</span>
                      )}
                      {fanTier !== 'Member' && (
                        <span style={{ fontSize: '9px', fontWeight: 500, padding: '2px 7px', borderRadius: '99px', background: getTierColor(fanTier), color: getTierTextColor(fanTier), letterSpacing: '0.06em', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0 }}>
                          {fanTier.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Tap to open</div>
                  </div>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                    <polyline points="9 18 15 12 9 6"/>
                  </svg>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Floating search FAB */}
      {!searchOpen && (
        <button
          onClick={() => setSearchOpen(true)}
          style={{
            position: 'fixed',
            bottom: 'calc(var(--bottom-nav-h) + 20px)',
            right: '20px',
            width: '48px', height: '48px', borderRadius: '50%',
            background: 'var(--card)', border: '1px solid var(--border)',
            boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
            cursor: 'pointer', zIndex: 45,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
          </svg>
        </button>
      )}

      {/* Chat pane overlay */}
      {mobileView === 'chat' && selectedConv && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--bg)', display: 'flex', flexDirection: 'column', paddingBottom: 'calc(60px + env(safe-area-inset-bottom))' }}>
          {/* Header */}
          <div
            onClick={() => router.push(`/profile/${selectedConv.otherProfile?.id}`)}
            style={{
              padding: '12px 16px 10px',
              paddingTop: 'calc(12px + env(safe-area-inset-top))',
              borderBottom: '1px solid var(--border)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0, background: 'var(--card)', cursor: 'pointer', position: 'relative',
            }}
          >
            <button
              onClick={e => { e.stopPropagation(); backToList() }}
              style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '20px', lineHeight: 1, padding: 0 }}
            >
              ←
            </button>
            <div onClick={e => e.stopPropagation()} style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)' }}>
              {!ghostMode ? (
                <button onClick={startGhostSession} style={{ padding: '5px 10px', borderRadius: '8px', cursor: 'pointer', border: '1px solid rgba(155,111,232,0.25)', background: 'rgba(155,111,232,0.06)', color: 'rgba(155,111,232,0.8)', fontSize: '11px', fontWeight: 500, fontFamily: 'Space Grotesk, sans-serif' }}>👻</button>
              ) : (
                <button onClick={endGhostSession} style={{ padding: '5px 10px', borderRadius: '8px', cursor: 'pointer', border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.06)', color: 'var(--red)', fontSize: '11px', fontWeight: 500, fontFamily: 'Space Grotesk, sans-serif' }}>End</button>
              )}
            </div>
            <div style={{ width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0, background: selectedConv.otherProfile?.avatar_url ? 'transparent' : 'var(--teal)', border: ghostMode ? '2px solid rgba(155,111,232,0.4)' : 'none', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {selectedConv.otherProfile?.avatar_url ? (
                <img src={selectedConv.otherProfile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '16px', fontWeight: 500, color: '#fff' }}>
                  {selectedConv.otherProfile?.display_name?.[0]?.toUpperCase() ?? '?'}
                </span>
              )}
            </div>
            <div style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', fontWeight: 500, color: 'var(--text)', marginTop: '4px' }}>
              {selectedConv.otherProfile?.display_name ?? 'Unknown'}
            </div>
            {ghostMode && (
              <div style={{ fontSize: '10px', color: GHOST, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '0.5px', marginTop: '2px' }}>GHOST SESSION ACTIVE</div>
            )}
          </div>

          {ghostMode && (
            <div style={{ background: 'rgba(155,111,232,0.07)', borderBottom: '1px solid rgba(155,111,232,0.15)', padding: '8px 18px', fontSize: '11px', color: GHOST, display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0 }}>
              👻 Messages are not saved. Both sides clear when session ends.
            </div>
          )}


          <div style={{ flex: 1, overflowY: 'auto', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {messages.length === 0 && (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '30px', fontFamily: 'Space Grotesk, sans-serif' }}>
                {ghostMode ? '👻 Ghost session active. Messages vanish when ended.' : 'Say hello.'}
              </div>
            )}
            {showTyping && (
              <div style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: '5px', padding: '10px 14px', background: 'var(--card)', borderRadius: '14px 14px 14px 3px', border: '1px solid var(--border)' }}>
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </div>
            )}
            {messages.map((msg: any, i: number) => {
              const isMine = msg.sender_id === user?.id
              const prevMsg = messages[i - 1]
              const differentSender = i > 0 && (prevMsg as any)?.sender_id !== msg.sender_id
              const isStoryReply = msg.payload?.type === 'story_reply'
              const msgDateStr = msg.created_at ? new Date(msg.created_at).toDateString() : null
              const prevDateStr = prevMsg?.created_at ? new Date(prevMsg.created_at).toDateString() : null
              const showDateDivider = msgDateStr && msgDateStr !== prevDateStr
              return (
                <Fragment key={msg.id}>
                  {showDateDivider && (
                    <div style={{ textAlign: 'center', margin: '16px 0', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                      {formatDayLabel(msg.created_at)}
                    </div>
                  )}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start', marginTop: differentSender ? '8px' : '0' }}>
                  {isStoryReply ? (
                    <div style={{ maxWidth: '75%', display: 'flex', flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start', gap: '6px' }}>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', paddingLeft: isMine ? 0 : '4px', paddingRight: isMine ? '4px' : 0 }}>Replied to your story</span>
                      {msg.payload?.story_thumbnail_url && (
                        <div
                          onClick={() => handleStoryReplyTap(msg)}
                          style={{ width: '120px', flexShrink: 0, aspectRatio: '9/16', borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--border)', cursor: 'pointer' }}
                        >
                          {msg.payload.story_thumbnail_url.match(/\.(mp4|mov|webm)/i)
                            ? <video src={msg.payload.story_thumbnail_url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted playsInline />
                            : <img src={msg.payload.story_thumbnail_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          }
                        </div>
                      )}
                      {msg.content ? (
                        <div style={{
                          padding: '10px 14px', fontSize: '14px', lineHeight: 1.55,
                          background: msg.failed ? 'rgba(239,68,68,0.08)' : isMine ? (ghostMode ? 'rgba(155,111,232,0.6)' : 'var(--teal)') : (ghostMode ? 'rgba(155,111,232,0.12)' : 'var(--card)'),
                          color: msg.failed ? '#ef4444' : (isMine ? '#fff' : 'var(--text)'),
                          borderRadius: isMine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                          border: msg.failed ? '1px solid rgba(239,68,68,0.2)' : (!isMine && !ghostMode ? '1px solid var(--border)' : 'none'),
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}>
                          {msg.content}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div style={{
                      maxWidth: '75%', padding: '10px 14px', fontSize: '14px', lineHeight: 1.55,
                      background: msg.failed ? 'rgba(239,68,68,0.08)' : isMine ? (ghostMode ? 'rgba(155,111,232,0.6)' : 'var(--teal)') : (ghostMode ? 'rgba(155,111,232,0.12)' : 'var(--card)'),
                      color: msg.failed ? '#ef4444' : (isMine ? '#fff' : 'var(--text)'),
                      borderRadius: isMine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                      border: msg.failed ? '1px solid rgba(239,68,68,0.2)' : (!isMine && !ghostMode ? '1px solid var(--border)' : 'none'),
                      fontFamily: 'Space Grotesk, sans-serif',
                    }}>
                      {msg.content ? (
                        <span>{msg.content}</span>
                      ) : msg.payload?.type === 'story_reply' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {msg.payload.story_thumbnail_url && (
                            <img
                              src={msg.payload.story_thumbnail_url}
                              alt=""
                              style={{ width: '60px', height: '80px', objectFit: 'cover', borderRadius: '6px' }}
                            />
                          )}
                          <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', fontFamily: 'Space Grotesk, sans-serif' }}>
                            Replied to your story
                          </span>
                        </div>
                      ) : null}
                    </div>
                  )}
                  {msg.failed ? (
                    <button onClick={() => retryMessage(msg)} style={{ marginTop: '3px', background: 'none', border: 'none', color: '#ef4444', fontSize: '10px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', padding: 0 }}>Failed · Tap to retry</button>
                  ) : msg.created_at ? (
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '3px' }}>{formatMsgTime(msg.created_at)}</span>
                  ) : null}
                </div>
                </Fragment>
              )
            })}
            <div ref={messagesEndRef} />
          </div>

          <div style={{ padding: '10px 14px', paddingBottom: 'calc(10px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--border)', background: 'var(--bg)', flexShrink: 0, display: 'flex', alignItems: 'center' }}>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', background: 'var(--card)', border: `1px solid ${ghostMode ? 'rgba(155,111,232,0.3)' : 'var(--border)'}`, borderRadius: '99px', padding: '2px 2px 2px 16px' }}>
              <input
                type="text"
                value={newMessage}
                onChange={e => setNewMessage(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendMessage()}
                placeholder={ghostMode ? '👻 Not saved…' : 'Message…'}
                style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: 'var(--text)', fontSize: '14px', padding: '8px 0', fontFamily: 'Space Grotesk, sans-serif' }}
              />
              <button
                onClick={sendMessage}
                style={{ width: '36px', height: '36px', borderRadius: '50%', border: 'none', background: ghostMode ? GHOST : 'var(--teal)', color: '#fff', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background .2s' }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete conversation confirm */}
      {deleteConfirmId && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
          onClick={() => setDeleteConfirmId(null)}
        >
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--card)', borderRadius: '16px', padding: '28px 24px', width: '100%', maxWidth: '320px', border: '1px solid var(--border)' }}>
            <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '10px' }}>Delete conversation?</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, marginBottom: '24px' }}>All messages will be permanently deleted. This cannot be undone.</p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => setDeleteConfirmId(null)} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', cursor: 'pointer' }}>Cancel</button>
              <button onClick={() => handleDeleteConversation(deleteConfirmId)} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: 'none', background: '#ef4444', color: '#fff', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, cursor: 'pointer' }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 20px)', left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(30,30,30,0.92)', color: '#fff',
          padding: '10px 18px', borderRadius: '20px',
          fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif',
          zIndex: 300, whiteSpace: 'nowrap', pointerEvents: 'none',
        }}>
          {toast}
        </div>
      )}

      {storyViewerData && (
        <StoryViewer
          stories={storyViewerData.stories}
          creatorName={storyViewerData.name}
          creatorAvatar={storyViewerData.avatar}
          creatorId={storyViewerData.creatorId}
          isOwnStory={false}
          onClose={() => setStoryViewerData(null)}
          onAllViewed={() => {
            setViewedInSession(prev => new Set([...prev, storyViewerData.creatorId]))
            setStoryViewerData(null)
          }}
        />
      )}

      <style>{`
        .story-row { scrollbar-width: none; }
        .story-row::-webkit-scrollbar { display: none; }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}

export default function ChatPageWrapper() {
  return (
    <Suspense>
      <MessagesPage />
    </Suspense>
  )
}
