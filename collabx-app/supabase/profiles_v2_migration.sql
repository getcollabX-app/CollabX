-- Profiles v2 migration
-- Run in Supabase Dashboard -> SQL Editor
-- Safe to re-run (uses IF NOT EXISTS)

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone              text,
  ADD COLUMN IF NOT EXISTS contact_preference text DEFAULT 'inapp';
