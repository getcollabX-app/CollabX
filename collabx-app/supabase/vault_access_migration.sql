-- vault_access_migration.sql
-- Extends the existing content_access table with vault-subscription columns.
-- CREATE TABLE IF NOT EXISTS is a no-op if the table already exists;
-- the ALTER TABLE statements add missing columns idempotently.

CREATE TABLE IF NOT EXISTS public.content_access (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  fan_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  creator_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  access_type text DEFAULT 'vault_subscription',
  started_at timestamptz DEFAULT now(),
  expires_at timestamptz,
  stripe_session_id text,
  amount_cents integer,
  UNIQUE(fan_id, creator_id, access_type)
);

-- Add columns if the table already existed with the old schema (user_id / granted_at)
ALTER TABLE public.content_access
  ADD COLUMN IF NOT EXISTS fan_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS access_type text DEFAULT 'vault_subscription',
  ADD COLUMN IF NOT EXISTS started_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS stripe_session_id text,
  ADD COLUMN IF NOT EXISTS amount_cents integer;

-- Add unique constraint for the new vault flow (idempotent)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'content_access_fan_id_creator_id_access_type_key'
  ) THEN
    ALTER TABLE public.content_access
      ADD CONSTRAINT content_access_fan_id_creator_id_access_type_key
      UNIQUE (fan_id, creator_id, access_type);
  END IF;
END $$;

ALTER TABLE public.content_access ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'content_access'
    AND policyname = 'Users read own access'
  ) THEN
    CREATE POLICY "Users read own access" ON public.content_access
      FOR SELECT USING (auth.uid() = fan_id OR auth.uid() = user_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'content_access'
    AND policyname = 'Service role manages access'
  ) THEN
    CREATE POLICY "Service role manages access" ON public.content_access
      FOR ALL USING (true);
  END IF;
END $$;
