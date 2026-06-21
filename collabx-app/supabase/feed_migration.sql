-- Feed feature migration
-- Run in Supabase Dashboard → SQL Editor

-- Add caption and token_count to reels
ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS caption      text,
  ADD COLUMN IF NOT EXISTS token_count  integer NOT NULL DEFAULT 0;

-- Likes table
CREATE TABLE IF NOT EXISTS public.likes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reference_id   uuid NOT NULL,
  reference_type text NOT NULL,
  created_at     timestamptz DEFAULT now(),
  UNIQUE(user_id, reference_id, reference_type)
);

ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'likes' AND policyname = 'Users manage own likes') THEN
    CREATE POLICY "Users manage own likes" ON public.likes FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- Token packages table
CREATE TABLE IF NOT EXISTS public.token_packages (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_amount  integer NOT NULL,
  price_cents   integer NOT NULL,
  label         text,
  active        boolean DEFAULT true,
  created_at    timestamptz DEFAULT now()
);

ALTER TABLE public.token_packages ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'token_packages' AND policyname = 'Anyone reads active packages') THEN
    CREATE POLICY "Anyone reads active packages" ON public.token_packages FOR SELECT USING (active = true);
  END IF;
END $$;

INSERT INTO public.token_packages (token_amount, price_cents, label)
VALUES
  (10,  199,  '10 Tokens'),
  (50,  799,  '50 Tokens'),
  (150, 1999, '150 Tokens')
ON CONFLICT DO NOTHING;
