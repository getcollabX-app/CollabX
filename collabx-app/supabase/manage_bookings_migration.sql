-- Manage Bookings page: granular per-audience booking controls and rates
ALTER TABLE public.creator_listings
  ADD COLUMN IF NOT EXISTS agency_bookings_enabled    boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS fan_meetup_bookings_enabled boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS creator_bookings_enabled   boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS ask_for_offers_agency      boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS ask_for_offers_fans        boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS ask_for_offers_creators    boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS agency_rates               jsonb,
  ADD COLUMN IF NOT EXISTS agency_min_rating          integer,
  ADD COLUMN IF NOT EXISTS fan_min_rating             integer,
  ADD COLUMN IF NOT EXISTS creator_min_rating         integer;
