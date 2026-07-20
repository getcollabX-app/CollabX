-- feed_algorithm.sql
-- DO NOT RUN IN CI — apply manually via Supabase SQL Editor.
-- Safe to re-run (uses IF NOT EXISTS / IF NOT EXISTS guards).
--
-- 1. seen_reels  — tracks which reels each user has watched (for feed de-duplication)
-- 2. is_admin_pinned on reels — lets the admin inject specific reels into everyone's feed

-- ── seen_reels ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.seen_reels (
  user_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reel_id  uuid NOT NULL REFERENCES public.reels(id)    ON DELETE CASCADE,
  seen_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, reel_id)
);

ALTER TABLE public.seen_reels ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'seen_reels' AND policyname = 'seen_reels_self'
  ) THEN
    CREATE POLICY "seen_reels_self" ON public.seen_reels
      FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_seen_reels_user_seen_at
  ON public.seen_reels (user_id, seen_at DESC);

-- ── is_admin_pinned on reels ───────────────────────────────────────────────────

ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS is_admin_pinned boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_reels_admin_pinned
  ON public.reels (is_admin_pinned)
  WHERE is_admin_pinned = true;
