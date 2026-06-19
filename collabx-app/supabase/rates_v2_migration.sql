-- rates_v2_migration.sql
-- Run in Supabase Dashboard -> SQL Editor
-- Safe to re-run (uses IF NOT EXISTS)

ALTER TABLE public.creator_listings
  ADD COLUMN IF NOT EXISTS fan_rates jsonb,
  ADD COLUMN IF NOT EXISTS creator_rates jsonb;
