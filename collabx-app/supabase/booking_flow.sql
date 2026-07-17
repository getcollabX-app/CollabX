-- booking_flow.sql
-- DO NOT RUN IN CI — apply manually via Supabase SQL Editor.
-- Safe to re-run (uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
--
-- Covers:
--   1. creator_listings.booker_note (Section 1b)
--   2. booking_requests table + RLS (Section 2)
--   3. booking_offers table + RLS (Section 2, append-only ping-pong history)
--   4. messages.message_type + messages.booking_request_id columns (Section 3)
--   5. purchases.type CHECK snapshot — 'booking' already present, no ALTER needed

-- ── 1. Booker note on creator listing ────────────────────────────────────────
ALTER TABLE public.creator_listings
  ADD COLUMN IF NOT EXISTS booker_note text;

-- ── 2. booking_requests — one row per booking attempt ────────────────────────
-- Status machine:
--   pending  → countered | declined | accepted
--   countered → countered | declined | accepted   (unlimited rounds)
--   accepted  → paid → confirmed
CREATE TABLE IF NOT EXISTS public.booking_requests (
  id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  booker_id       uuid          NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  creator_id      uuid          NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id uuid          NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  date            date          NULL,
  time            text          NULL,
  location        text          NULL,
  duration        text          NULL,
  notes           text          NULL,
  amount          numeric(10,2) NOT NULL,
  status          text          NOT NULL DEFAULT 'pending'
                                CHECK (status IN ('pending','countered','declined','accepted','paid','confirmed')),
  created_at      timestamptz   NOT NULL DEFAULT now(),
  updated_at      timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE public.booking_requests ENABLE ROW LEVEL SECURITY;

-- pg_policies for booking_requests (snapshot):
--   booking_requests_select  SELECT  auth.uid() = booker_id OR auth.uid() = creator_id
--   booking_requests_insert  INSERT  auth.uid() = booker_id
--   booking_requests_update  UPDATE  auth.uid() = booker_id OR auth.uid() = creator_id

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='booking_requests' AND policyname='booking_requests_select') THEN
    CREATE POLICY "booking_requests_select" ON public.booking_requests FOR SELECT
      USING (auth.uid() = booker_id OR auth.uid() = creator_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='booking_requests' AND policyname='booking_requests_insert') THEN
    CREATE POLICY "booking_requests_insert" ON public.booking_requests FOR INSERT
      WITH CHECK (auth.uid() = booker_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='booking_requests' AND policyname='booking_requests_update') THEN
    CREATE POLICY "booking_requests_update" ON public.booking_requests FOR UPDATE
      USING (auth.uid() = booker_id OR auth.uid() = creator_id);
  END IF;
END $$;

-- ── 3. booking_offers — append-only counter history ──────────────────────────
-- Justification: each counter creates a new row; the latest row by created_at
-- is the live offer. UPDATE-based approach would destroy counter history.
CREATE TABLE IF NOT EXISTS public.booking_offers (
  id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_request_id uuid          NOT NULL REFERENCES public.booking_requests(id) ON DELETE CASCADE,
  offered_by         uuid          NOT NULL REFERENCES public.profiles(id),
  amount             numeric(10,2) NOT NULL,
  date               date          NULL,
  time               text          NULL,
  location           text          NULL,
  duration           text          NULL,
  notes              text          NULL,
  created_at         timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE public.booking_offers ENABLE ROW LEVEL SECURITY;

-- pg_policies for booking_offers (snapshot):
--   booking_offers_select  SELECT  participant via booking_requests
--   booking_offers_insert  INSERT  offered_by = auth.uid() AND participant via booking_requests

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='booking_offers' AND policyname='booking_offers_select') THEN
    CREATE POLICY "booking_offers_select" ON public.booking_offers FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.booking_requests br
          WHERE br.id = booking_request_id
            AND (br.booker_id = auth.uid() OR br.creator_id = auth.uid())
        )
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='booking_offers' AND policyname='booking_offers_insert') THEN
    CREATE POLICY "booking_offers_insert" ON public.booking_offers FOR INSERT
      WITH CHECK (
        auth.uid() = offered_by
        AND EXISTS (
          SELECT 1 FROM public.booking_requests br
          WHERE br.id = booking_request_id
            AND (br.booker_id = auth.uid() OR br.creator_id = auth.uid())
        )
      );
  END IF;
END $$;

-- ── 4. messages — add message_type and booking_request_id ────────────────────
-- message_type values:
--   'text'             regular chat (default)
--   'booking_request'  initial request card from booker
--   'booking_counter'  counter offer (either party)
--   'booking_declined' declined terminal card
--   'collab_fee'       fee breakdown card → triggers payment for booker
--   'booking_confirmed' post-payment confirmation for both

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS message_type text NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS booking_request_id uuid REFERENCES public.booking_requests(id);

-- ── 5. purchases.type CHECK snapshot ────────────────────────────────────────
-- Already: check (type in ('booking', 'boost_credits', 'content_access'))
-- 'booking' is present — NO ALTER needed.
