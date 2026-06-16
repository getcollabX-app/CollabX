-- Booking flow v2 migration
-- Run in Supabase Dashboard → SQL Editor
-- Safe to re-run (uses IF NOT EXISTS)

-- If the status column has a check constraint, drop it first:
-- ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;

-- New status values added: awaiting_payment, countered, declined
-- (existing: pending, confirmed, completed, cancelled, disputed)

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS counter_offer_date  date,
  ADD COLUMN IF NOT EXISTS counter_offer_time  text,
  ADD COLUMN IF NOT EXISTS counter_offer_fee   numeric(10,2),
  ADD COLUMN IF NOT EXISTS booker_phone        text,
  ADD COLUMN IF NOT EXISTS booker_city         text,
  ADD COLUMN IF NOT EXISTS selected_rate_id    text,
  ADD COLUMN IF NOT EXISTS time_of_day         text,
  ADD COLUMN IF NOT EXISTS payment_status      text;
