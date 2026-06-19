-- verification_v2_migration.sql
-- Run in Supabase Dashboard -> SQL Editor
-- Safe to re-run (uses IF NOT EXISTS)

ALTER TABLE public.verifications
  ADD COLUMN IF NOT EXISTS additional_handles jsonb;
