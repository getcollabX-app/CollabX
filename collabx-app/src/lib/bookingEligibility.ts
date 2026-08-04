// Mirrors create_booking_request's exact gating logic (supabase/booking_consent_enforcement.sql)
// so every surface that shows a "Book" affordance agrees with what the RPC will actually allow.
// Keep this in sync if that RPC's logic ever changes.

export interface BookingListingFlags {
  accept_bookings?: boolean | null
  booking_audience?: string | null
  agency_bookings_enabled?: boolean | null
  fan_meetup_bookings_enabled?: boolean | null
  creator_bookings_enabled?: boolean | null
}

export function canBookCreator(bookerType: string | null | undefined, listing: BookingListingFlags | null | undefined): boolean {
  if (!listing) return true // no listing row => product default: bookings enabled
  const acceptsBookings = (listing.accept_bookings ?? true) && (listing.booking_audience ?? 'all') !== 'none'
  const audienceEnabled = bookerType === 'studio'
    ? (listing.agency_bookings_enabled ?? true)
    : bookerType === 'creator' || bookerType === 'verified_creator'
      ? (listing.creator_bookings_enabled ?? true)
      : (listing.fan_meetup_bookings_enabled ?? true)
  return acceptsBookings && audienceEnabled
}
