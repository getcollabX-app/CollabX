CREATE TABLE IF NOT EXISTS public.admin_content_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content_type text NOT NULL CHECK (content_type IN ('reel', 'card')),
  content_id uuid NOT NULL,
  queue_position integer NOT NULL CHECK (queue_position >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(viewer_id, content_type, content_id),
  UNIQUE(viewer_id, content_type, queue_position)
);

ALTER TABLE public.admin_content_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_content_overrides FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_content_overrides TO service_role;
CREATE INDEX IF NOT EXISTS admin_content_overrides_viewer_queue_idx ON public.admin_content_overrides(viewer_id, content_type, queue_position);

CREATE OR REPLACE FUNCTION public.set_admin_content_overrides(p_viewer_id uuid, p_reel_ids uuid[], p_card_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_viewer_id) THEN RAISE EXCEPTION 'Viewer not found'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(coalesce(p_reel_ids, '{}'::uuid[])) id WHERE NOT EXISTS (SELECT 1 FROM public.reels r WHERE r.id = id)) THEN RAISE EXCEPTION 'Invalid Reel'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(coalesce(p_card_ids, '{}'::uuid[])) id WHERE NOT EXISTS (SELECT 1 FROM public.creator_listings c WHERE c.profile_id = id)) THEN RAISE EXCEPTION 'Invalid card'; END IF;
  DELETE FROM public.admin_content_overrides WHERE viewer_id = p_viewer_id;
  INSERT INTO public.admin_content_overrides(viewer_id, content_type, content_id, queue_position)
    SELECT p_viewer_id, 'reel', id, ordinality - 1 FROM unnest(coalesce(p_reel_ids, '{}'::uuid[])) WITH ORDINALITY AS items(id, ordinality);
  INSERT INTO public.admin_content_overrides(viewer_id, content_type, content_id, queue_position)
    SELECT p_viewer_id, 'card', id, ordinality - 1 FROM unnest(coalesce(p_card_ids, '{}'::uuid[])) WITH ORDINALITY AS items(id, ordinality);
END; $$;
REVOKE ALL ON FUNCTION public.set_admin_content_overrides(uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_admin_content_overrides(uuid, uuid[], uuid[]) TO service_role;
