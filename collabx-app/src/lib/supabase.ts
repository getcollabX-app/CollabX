import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { Profile } from '@/types'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

function makeClient(): SupabaseClient {
  if (typeof window !== 'undefined') console.log('[REMOUNT] makeClient t=' + Date.now())
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
      storage: typeof window !== 'undefined' ? localStorage : undefined,
      storageKey: 'collabx-auth',
    },
    realtime: {
      heartbeatIntervalMs: 15000,
      reconnectAfterMs: (tries: number) => Math.min(tries * 1000, 10000),
      timeout: 20000,
    },
  })
}

// Mutable reference — always points to the live client.
let _client = makeClient()
// Monotonically increasing — bumped on every rebuild so stale channel refs can be detected.
let clientGeneration = 0
export function getClientGeneration(): number { return clientGeneration }

// Generation listeners — called after every rebuildClient() so React can re-run data fetches.
const _generationListeners = new Set<() => void>()
export function subscribeClientGeneration(fn: () => void): () => void {
  _generationListeners.add(fn)
  return () => { _generationListeners.delete(fn) }
}

/** Ask mounted data consumers to revalidate without replacing the client. */
export function refreshClientData(): void {
  _generationListeners.forEach(fn => { try { fn() } catch {} })
}

// ── Managed channel registry ───────────────────────────────────────────────────
// Every channel created via createManagedChannel is registered here.
// rebuildClient() tears down all old channels and recreates them on the new client
// by re-running each configFn — consumers never touch raw channel objects.

type ChannelConfigFn = (ch: any) => void

interface ManagedEntry {
  name: string
  options?: any
  configFn: ChannelConfigFn
  channel: any
}

const channelRegistry: ManagedEntry[] = []

/** Recreate registered channels on the healthy client after an iOS suspension. */
export function reconnectManagedChannels(): void {
  if (typeof window === 'undefined') return
  channelRegistry.forEach(entry => {
    try { _client.removeChannel(entry.channel) } catch {}
    const next = entry.options
      ? (_client as any).channel(entry.name, entry.options)
      : (_client as any).channel(entry.name)
    ;(next as any).__cx_gen = clientGeneration
    entry.channel = next
    entry.configFn(next)
  })
}

export interface ChannelHandle {
  /** Remove from registry and tear down the channel. Call on component unmount. */
  unregister(): void
  /** Forward a send() to the current live channel (broadcast channels). */
  send(payload: any): Promise<any>
}

/**
 * Create a realtime channel that survives client rebuilds.
 * configFn receives the fresh channel and must call .on(...).subscribe() on it.
 * On rebuild the registry calls configFn again on the new channel automatically.
 * Call handle.unregister() on unmount to remove from registry and close the channel.
 */
export function createManagedChannel(
  name: string,
  configFn: ChannelConfigFn,
  options?: any,
): ChannelHandle {
  const ch = options
    ? (_client as any).channel(name, options)
    : (_client as any).channel(name)
  ;(ch as any).__cx_gen = clientGeneration
  configFn(ch)
  const entry: ManagedEntry = { name, options, configFn, channel: ch }
  channelRegistry.push(entry)
  return {
    unregister() {
      const idx = channelRegistry.indexOf(entry)
      if (idx !== -1) channelRegistry.splice(idx, 1)
      try { _client.removeChannel(entry.channel) } catch {}
    },
    send(payload: any) {
      return (entry.channel as any).send(payload)
    },
  }
}

// Stable Proxy — exported name never changes so zero consumer files need updating.
// Every property access is forwarded to _client at call time; methods are bound so
// `this` inside supabase-js internals resolves to the current client instance.
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const val = (_client as any)[prop]
    return typeof val === 'function' ? val.bind(_client) : val
  },
  set(_target, prop, value) {
    ;(_client as any)[prop] = value
    return true
  },
})

// Swap the live client and recreate all registered channels on the new instance.
export function rebuildClient(notifyWhenReady = true): void {
  if (typeof window === 'undefined') return
  console.log('[REMOUNT] rebuildClient gen=' + (clientGeneration + 1) + ' t=' + Date.now())
  const old = _client
  _client = makeClient()
  clientGeneration++

  // Recreate every registered channel on the new client (best-effort teardown of old).
  channelRegistry.forEach(entry => {
    try { old.removeChannel(entry.channel) } catch {}
    const newCh = entry.options
      ? (_client as any).channel(entry.name, entry.options)
      : (_client as any).channel(entry.name)
    ;(newCh as any).__cx_gen = clientGeneration
    entry.channel = newCh
    entry.configFn(newCh)
  })

  // Fully disconnect old client after handing off registry channels.
  setTimeout(() => {
    try { old.getChannels().forEach(ch => { try { old.removeChannel(ch) } catch {} }) } catch {}
    try { old.realtime.disconnect() } catch {}
  }, 0)

  // Notify React hooks so pages re-run their primary data fetches on the new client.
  if (notifyWhenReady) refreshClientData()
}

export async function isClientHealthy(): Promise<boolean> {
  try {
    const { error } = await supabase.auth.getSession()
    if (error) return false
    return true
  } catch {
    return false
  }
}

export async function safeQuery<T>(
  queryFn: () => PromiseLike<{ data: T | null; error: any }>,
  timeoutMs = 8000,
): Promise<{ data: T | null; error: any }> {
  return Promise.race([
    queryFn(),
    new Promise<{ data: null; error: any }>((resolve) =>
      setTimeout(
        () => resolve({ data: null, error: { message: 'Query timeout - client may be stale' } }),
        timeoutMs,
      ),
    ),
  ])
}

export const signUp = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signUp({ email, password })
  return { data, error }
}

export const signIn = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  return { data, error }
}

export const signOut = async () => {
  const { error } = await supabase.auth.signOut()
  return { error }
}

export const getSession = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  return session
}

export const getProfile = async (userId: string) => {
  const { data, error } = await supabase.rpc('get_my_profile')
  const own = data as Profile | null
  if (own && own.id !== userId) return { data: null, error: new Error('Profile owner mismatch') }
  return { data: own, error }
}

export const createProfile = async (profile: Partial<Profile>) => {
  const { error } = await supabase.from('profiles').insert(profile)
  if (error) return { data: null, error }
  return getProfile(String(profile.id ?? ''))
}

export const updateProfile = async (userId: string, updates: Partial<Profile>) => {
  const { error } = await supabase.from('profiles').update(updates).eq('id', userId)
  if (error) return { data: null, error }
  return getProfile(userId)
}

export const getCreatorListings = async (filters?: {
  city?: string
  categories?: string[]
  travel?: boolean
  type?: string
  search?: string
}) => {
  let query = supabase
    .from('creator_listings')
    .select('*, profile:profiles(id, username, display_name, user_type, bio, location, city, base_rate, subscription_price, travel_willing, avatar_url, cx_verified, available_now, discovery_card_urls)')
    .eq('visible', true)

  if (filters?.city) query = query.eq('profile.city', filters.city)
  if (filters?.travel) query = query.eq('profile.travel_willing', true)

  const { data, error } = await query
  return { data, error }
}

export const getBookings = async (userId: string) => {
  const { data, error } = await supabase
    .from('bookings')
    .select(`
      *,
      booker:profiles!booker_id(id, display_name, avatar_url, user_type),
      creator:profiles!creator_id(id, display_name, avatar_url, user_type)
    `)
    .or(`booker_id.eq.${userId},creator_id.eq.${userId}`)
    .order('created_at', { ascending: false })
  return { data, error }
}

export const createBooking = async (booking: {
  creator_id: string
  booker_id: string
  shoot_date: string
  content_type: string
  notes?: string
  total_amount: number
  bid_amount?: number
}) => {
  const escrow_held = Math.round(booking.total_amount * 0.8)
  const { data, error } = await supabase
    .from('bookings')
    .insert({
      ...booking,
      escrow_held,
      released_amount: Math.round(booking.total_amount * 0.2),
      status: 'pending'
    })
    .select()
    .single()
  return { data, error }
}

export const getConversations = async (userId: string) => {
  const { data, error } = await supabase
    .from('conversations')
    .select(`
      *,
      participant_1_profile:profiles!participant_1(id, display_name, avatar_url, user_type),
      participant_2_profile:profiles!participant_2(id, display_name, avatar_url, user_type)
    `)
    .or(`participant_1.eq.${userId},participant_2.eq.${userId}`)
    .order('created_at', { ascending: false })
  return { data, error }
}

export const getMessages = async (conversationId: string) => {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
  return { data, error }
}

export const sendMessage = async (
  conversationId: string,
  senderId: string,
  content: string,
  isGhost: boolean = false
) => {
  if (isGhost) return { data: null, error: null }
  void senderId // The database derives and verifies the sender from the authenticated session.
  const { data, error } = await (supabase as any).rpc('send_chat_message', {
    p_conversation_id: conversationId,
    p_content: content,
    p_payload: null,
  })
  return { data, error }
}
