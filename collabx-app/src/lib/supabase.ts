import { createClient } from '@supabase/supabase-js'
import { Profile } from '@/types'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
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

export async function isClientHealthy(): Promise<boolean> {
  try {
    const timeoutId = setTimeout(() => {}, 5000)
    const { error } = await supabase.auth.getSession()
    clearTimeout(timeoutId)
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