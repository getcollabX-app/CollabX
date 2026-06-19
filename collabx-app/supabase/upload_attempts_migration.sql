-- upload_attempts table migration
-- Run in Supabase Dashboard -> SQL Editor
-- Safe to re-run (uses IF NOT EXISTS)

CREATE TABLE IF NOT EXISTS public.upload_attempts (
  id              uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  file_size_bytes bigint,
  file_name       text,
  attempted_at    timestamptz DEFAULT now()
);

ALTER TABLE public.upload_attempts ENABLE ROW LEVEL SECURITY;

-- Admin-only table: creators can insert their own rows, nobody can read
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'upload_attempts' AND policyname = 'Users insert own upload attempts'
  ) THEN
    CREATE POLICY "Users insert own upload attempts" ON public.upload_attempts
      FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
END
$$;
