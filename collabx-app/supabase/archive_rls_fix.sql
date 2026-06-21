-- Fix: Allow creators to SELECT their own stories regardless of expires_at / is_archived.
-- The existing FOR ALL policy covers INSERT/UPDATE/DELETE but Supabase RLS evaluates
-- SELECT separately, so a dedicated SELECT policy is needed for archive reads.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'stories'
      AND policyname = 'Creators read own archived stories'
  ) THEN
    CREATE POLICY "Creators read own archived stories" ON public.stories
      FOR SELECT USING (auth.uid() = creator_id);
  END IF;
END $$;
