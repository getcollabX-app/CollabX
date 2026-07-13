import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { Profile } from '@/types'
import { returnTimer } from '@/lib/returnTimer' // TEMP TIMING

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

function makeClient(): SupabaseClient {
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

// ── qt-timeout belt trigger ───────────────────────────────────────────────────
// If 3+ qt-timeouts hit within 10 s on the same generation, the client is
// almost certainly stuck on initializePromise. Trigger an emergency rebuild
// regardless of hidden-duration (FIX 2 — death-rattle detector).
let _qtTimeouts = 0
let _qtWindowStart = 0
let _qtRebuildScheduled = false

export function reportQtTimeout(op: string): void {
  if (typeof window === 'undefined') return
  const now = Date.now()
  if (_qtWindowStart === 0 || now - _qtWindowStart > 10000) {
    _qtTimeouts = 1
    _qtWindowStart = now
    _qtRebuildScheduled = false
  } else {
    _qtTimeouts++
  }
  returnTimer.mark('qt-burst', { count: _qtTimeouts, op, gen: clientGeneration }) // TEMP TIMING
  if (_qtTimeouts >= 3 && !_qtRebuildScheduled) {
    _qtRebuildScheduled = true
    console.warn('[supabase] 3 qt-timeouts in 10s (gen', clientGeneration, ') — emergency rebuild')
    try { rebuildClient() } catch {}
  }
}

// Stable Proxy — exported name never changes so zero consumer files need updating.
// Every property access is forwarded to _client at call time; methods are bound so
// `this` inside supabase-js internals resolves to the current client instance.
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    // Stamp every channel created through the proxy with the current generation so
    // removeChannel can cheaply detect cross-generation (stale) channel objects.
    if (prop === 'channel') {
      return function(...args: any[]) {
        const ch = (_client as any).channel.apply(_client, args)
        ;(ch as any).__cx_gen = clientGeneration
        return ch
      }
    }
    // Belt-and-suspenders: if any call site missed the FIX 2 gen check and passes
    // a stale channel, swallow it here instead of forwarding to the new client.
    if (prop === 'removeChannel') {
      return function(ch: any) {
        if (ch && (ch as any).__cx_gen !== undefined && (ch as any).__cx_gen !== clientGeneration) {
          console.warn('[supabase] removeChannel: stale gen', (ch as any).__cx_gen, '(current:', clientGeneration, ') — ignored')
          return Promise.resolve()
        }
        return (_client as any).removeChannel.call(_client, ch)
      }
    }
    const val = (_client as any)[prop]
    return typeof val === 'function' ? val.bind(_client) : val
  },
  set(_target, prop, value) {
    ;(_client as any)[prop] = value
    return true
  },
})

// Swap the live client — called by AuthContext on return from long suspension.
// The new client reads the persisted session from localStorage automatically.
// Callers must listen for 'cx-client-rebuilt' to re-register auth listeners.
export function rebuildClient(): void {
  if (typeof window === 'undefined') return
  _qtTimeouts = 0; _qtWindowStart = 0; _qtRebuildScheduled = false  // reset burst counter
  returnTimer.mark('rebuild-start') // TEMP TIMING
  const old = _client
  _client = makeClient()
  clientGeneration++
  // Dispatch FIRST so auth listeners re-register on the new client immediately.
  // Old-client teardown is fire-and-forget — we never block the new client on it.
  window.dispatchEvent(new CustomEvent('cx-client-rebuilt'))
  returnTimer.mark('rebuild-swapped') // TEMP TIMING
  setTimeout(() => {
    try { old.getChannels().forEach(ch => { try { old.removeChannel(ch) } catch {} }) } catch {}
    try { old.realtime.disconnect() } catch {}
  }, 0)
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
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single()
  return { data: data as Profile | null, error }
}

export const createProfile = async (profile: Partial<Profile>) => {
  const { data, error } = await supabase
    .from('profiles')
    .insert(profile)
    .select()
    .single()
  return { data, error }
}

export const updateProfile = async (userId: string, updates: Partial<Profile>) => {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select()
    .single()
  return { data, error }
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
    .select(`*, profile:profiles(*)`)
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
      booker:profiles!booker_id(*),
      creator:profiles!creator_id(*)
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
      participant_1_profile:profiles!participant_1(*),
      participant_2_profile:profiles!participant_2(*)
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
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      content,
      is_ghost: false
    })
    .select()
    .single()
  return { data, error }
}
