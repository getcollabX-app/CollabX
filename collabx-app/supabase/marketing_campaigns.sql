CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  content_type text NOT NULL CHECK (content_type IN ('reel', 'card')),
  content_id uuid NOT NULL,
  placement_position integer NOT NULL DEFAULT 2 CHECK (placement_position BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'paused', 'ended')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.marketing_campaign_events (
  campaign_id uuid NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  impressed_at timestamptz,
  clicked_at timestamptz,
  PRIMARY KEY(campaign_id, viewer_id)
);
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaign_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_campaigns, public.marketing_campaign_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.marketing_campaigns, public.marketing_campaign_events TO service_role;

CREATE OR REPLACE FUNCTION public.record_marketing_event(p_campaign_id uuid, p_event text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE viewer uuid := auth.uid();
BEGIN
  IF viewer IS NULL OR p_event NOT IN ('impression','click') THEN RAISE EXCEPTION 'Invalid event'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.marketing_campaigns WHERE id=p_campaign_id AND status='active' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now())) THEN RETURN; END IF;
  INSERT INTO public.marketing_campaign_events(campaign_id,viewer_id,impressed_at,clicked_at)
  VALUES(p_campaign_id,viewer,CASE WHEN p_event='impression' THEN now() END,CASE WHEN p_event='click' THEN now() END)
  ON CONFLICT(campaign_id,viewer_id) DO UPDATE SET
    impressed_at=CASE WHEN p_event='impression' THEN coalesce(public.marketing_campaign_events.impressed_at,now()) ELSE public.marketing_campaign_events.impressed_at END,
    clicked_at=CASE WHEN p_event='click' THEN coalesce(public.marketing_campaign_events.clicked_at,now()) ELSE public.marketing_campaign_events.clicked_at END;
END; $$;
REVOKE ALL ON FUNCTION public.record_marketing_event(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_marketing_event(uuid,text) TO authenticated;
