-- booking_collab_fields.sql
-- DO NOT RUN IN CI — apply manually via Supabase SQL Editor.
-- Safe to re-run (uses ADD COLUMN IF NOT EXISTS).
--
-- Adds end_time column to support start/end time booking form.
-- Existing columns: time (→ start_time), location (→ city), notes (→ concept).

ALTER TABLE public.booking_requests
  ADD COLUMN IF NOT EXISTS end_time text NULL;

ALTER TABLE public.booking_offers
  ADD COLUMN IF NOT EXISTS end_time text NULL;
