export type UserType = 'creator' | 'verified_creator' | 'user' | 'studio' | 'brand'

export interface Profile {
  id: string
  username: string | null
  display_name: string | null
  user_type: UserType | null
  bio: string | null
  location: string | null
  city: string | null
  base_rate: number | null
  rates: Array<{ amount: number; unit: string; label: string }> | null
  subscription_price: number | null
  travel_willing: boolean
  of_handle: string | null
  x_handle: string | null
  ig_handle: string | null
  avatar_url: string | null
  verified: boolean
  phone_verified: boolean
  socials_verified: boolean
  cx_verified: boolean
  cancel_count: number
  banned: boolean
  response_time: string | null
  last_active: string
  created_at: string
}

export interface CreatorListing {
  id: string
  profile_id: string
  categories: string[]
  visible: boolean
  accept_bookings: boolean
  setup_complete: boolean
  boost_credits: number
  is_boosted: boolean
  boost_expires_at: string | null
  rating: number
  total_collabs: number
  follower_count: string | null
  created_at: string
  profile?: Profile
}

export interface Booking {
  id: string
  booker_id: string
  creator_id: string
  shoot_date: string
  content_type: string
  notes: string | null
  total_amount: number
  escrow_held: number
  released_amount: number
  status: 'pending' | 'confirmed' | 'shooting' | 'completed' | 'disputed' | 'cancelled'
  booker_confirmed: boolean
  creator_confirmed: boolean
  bid_amount: number | null
  created_at: string
  booker?: Profile
  creator?: Profile
}

export interface Message {
  id: string
  conversation_id: string
  sender_id: string
  content: string
  is_ghost: boolean
  read: boolean
  created_at: string
}

export interface Conversation {
  id: string
  participant_1: string
  participant_2: string
  is_ghost: boolean
  created_at: string
  other_profile?: Profile
  last_message?: Message
}

export interface Review {
  id: string
  booking_id: string
  reviewer_id: string
  reviewed_id: string
  rating: number
  content: string
  created_at: string
  reviewer?: Profile
}

export interface BrandDeal {
  id: string
  brand_id: string
  title: string
  description: string
  budget: number
  content_type: string
  timeline: string
  location_preference: string | null
  status: string
  created_at: string
}