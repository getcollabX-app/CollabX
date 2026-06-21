-- Stories feature migration
-- Run in Supabase Dashboard → SQL Editor

-- Stories table (create if missing, add columns if missing)
CREATE TABLE IF NOT EXISTS public.stories (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  media_url    text NOT NULL,
  media_type   text NOT NULL DEFAULT 'image',
  caption      text,
  expires_at   timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  is_archived  boolean NOT NULL DEFAULT false,
  created_at   timestamptz DEFAULT now()
);

ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'image';
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS caption    text;

ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'stories' AND policyname = 'Creators manage own stories') THEN
    CREATE POLICY "Creators manage own stories" ON public.stories FOR ALL USING (auth.uid() = creator_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'stories' AND policyname = 'Active stories readable by all') THEN
    CREATE POLICY "Active stories readable by all" ON public.stories FOR SELECT USING (expires_at > now() AND is_archived = false);
  END IF;
END $$;

-- story_views table
CREATE TABLE IF NOT EXISTS public.story_views (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id   uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  viewer_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  viewed_at  timestamptz DEFAULT now(),
  UNIQUE(story_id, viewer_id)
);

ALTER TABLE public.story_views ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'story_views' AND policyname = 'Users manage own story views') THEN
    CREATE POLICY "Users manage own story views" ON public.story_views FOR ALL USING (auth.uid() = viewer_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'story_views' AND policyname = 'Creators read views of own stories') THEN
    CREATE POLICY "Creators read views of own stories" ON public.story_views FOR SELECT
      USING (EXISTS (SELECT 1 FROM public.stories s WHERE s.id = story_id AND s.creator_id = auth.uid()));
  END IF;
END $$;
