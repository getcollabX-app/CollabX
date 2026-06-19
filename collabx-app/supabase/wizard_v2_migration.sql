-- Wizard v2 migration
-- Run in Supabase Dashboard -> SQL Editor
-- Safe to re-run (uses IF NOT EXISTS / DO blocks)

-- ── profiles additions ────────────────────────────────────────────────────────

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS date_of_birth          date,
  ADD COLUMN IF NOT EXISTS height_cm              integer,
  ADD COLUMN IF NOT EXISTS card_show_age          boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS card_show_bio          boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS card_show_height       boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS bio_word_limit         integer DEFAULT 150,
  ADD COLUMN IF NOT EXISTS verification_selfie_url text,
  ADD COLUMN IF NOT EXISTS verification_status    text DEFAULT 'unsubmitted',
  ADD COLUMN IF NOT EXISTS onlyfans_handle        text,
  ADD COLUMN IF NOT EXISTS fansly_handle          text,
  ADD COLUMN IF NOT EXISTS chaturbate_handle      text,
  ADD COLUMN IF NOT EXISTS setup_step             integer DEFAULT 1;

-- x_handle already exists on profiles (confirmed in types/index.ts)
-- phone already exists (profiles_v2_migration.sql)
-- contact_preference already exists (profiles_v2_migration.sql)
-- cx_verified already exists (confirmed in types/index.ts)
-- discovery_card_urls already exists (setup/page.tsx SQL comment)
-- preview_content_urls already exists
-- exclusive_content_urls already exists
-- content_unlock_price already exists

-- ── creator_listings additions ────────────────────────────────────────────────

ALTER TABLE public.creator_listings
  ADD COLUMN IF NOT EXISTS booking_audience   text,
  ADD COLUMN IF NOT EXISTS studio_rate_type   text DEFAULT 'discuss',
  ADD COLUMN IF NOT EXISTS fan_rate           numeric,
  ADD COLUMN IF NOT EXISTS creator_rate       numeric,
  ADD COLUMN IF NOT EXISTS rate_type          text,
  ADD COLUMN IF NOT EXISTS rates_roster_only  boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS apply_rate_to_all  boolean DEFAULT false;

-- ── verifications table ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.verifications (
  id               uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  profile_id       uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  selfie_url       text,
  x_handle         text,
  onlyfans_handle  text,
  fansly_handle    text,
  chaturbate_handle text,
  submitted_at     timestamptz DEFAULT now(),
  status           text DEFAULT 'pending',
  reviewed_at      timestamptz,
  reviewer_notes   text
);

ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'verifications' AND policyname = 'Creators manage own verifications'
  ) THEN
    CREATE POLICY "Creators manage own verifications" ON public.verifications
      FOR ALL USING (auth.uid() = profile_id);
  END IF;
END
$$;
