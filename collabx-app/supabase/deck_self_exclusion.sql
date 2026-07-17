-- deck_self_exclusion.sql
-- Full corrected definition of get_weighted_creators().
-- DO NOT RUN IN CI — apply manually via Supabase SQL editor or psql.
-- Uses CREATE OR REPLACE so safe to re-run.
--
-- Verify after deploy:
--   SELECT * FROM get_weighted_creators() WHERE profile_id = auth.uid();
--   → should return 0 rows for authenticated callers
--   SELECT count(*) FROM get_weighted_creators();
--   → should return same count as unauthenticated callers (exclusion is per-user)
--
-- Changes vs. any prior stale version:
--   1. NULL-safe self-exclusion: (auth.uid() IS NULL OR cl.profile_id <> auth.uid())
--      The old `cl.profile_id != auth.uid()` evaluates to NULL when auth.uid() is NULL,
--      which is falsy in WHERE — returning an empty deck for unauthenticated calls.
--   2. Sources p.discovery_card_urls (card_content_urls does NOT exist on profiles).
--   3. Full 22-column signature with visibility_score weighted ordering.
--   4. VOLATILE (not STABLE) because random() and auth.uid() vary per call.

CREATE OR REPLACE FUNCTION get_weighted_creators()
RETURNS TABLE (
  listing_id          uuid,
  profile_id          uuid,
  categories          text[],
  roster_price        numeric,
  roster_perks        text,
  display_name        text,
  bio                 text,
  city                text,
  base_rate           numeric,
  avatar_url          text,
  rates               jsonb,
  available_now       boolean,
  is_boosted          boolean,
  discovery_card_urls jsonb,
  cx_verified         boolean,
  subscription_price  numeric,
  boost_expires_at    timestamptz,
  total_collabs       integer,
  rating              numeric,
  setup_complete      boolean,
  visibility_score    numeric,
  created_at          timestamptz
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    cl.id                                                         AS listing_id,
    cl.profile_id,
    cl.categories,
    cl.roster_price,
    cl.roster_perks,
    p.display_name,
    p.bio,
    p.city,
    p.base_rate,
    p.avatar_url,
    p.rates,
    p.available_now,
    cl.is_boosted,
    p.discovery_card_urls,
    p.cx_verified,
    p.subscription_price,
    cl.boost_expires_at,
    cl.total_collabs,
    cl.rating,
    cl.setup_complete,

    -- Weighted visibility score (0–100).
    -- Factors: boost (40), collabs (20), completion (10), cards (15), available (10), recency (5).
    (
      -- Boost: active boost = 40 pts (is_boosted flag alone, without active expiry = 0)
      CASE WHEN cl.is_boosted AND cl.boost_expires_at > now() THEN 40 ELSE 0 END
      -- Collabs: 4 pts per completed collab, cap at 20 pts (5 collabs)
      + LEAST(COALESCE(cl.total_collabs, 0) * 4, 20)
      -- Profile completion: 10 pts if creator finished setup wizard
      + CASE WHEN cl.setup_complete THEN 10 ELSE 0 END
      -- Discovery cards: 5 pts per card, cap at 15 pts (3 cards)
      + LEAST(COALESCE(jsonb_array_length(p.discovery_card_urls), 0) * 5, 15)
      -- Available now: 10 pts
      + CASE WHEN p.available_now THEN 10 ELSE 0 END
      -- Recency: up to 5 pts, linear decay to 0 at 90 days
      + GREATEST(
          0,
          (5.0 * (1.0 - LEAST(EXTRACT(EPOCH FROM (now() - cl.created_at)) / 86400.0, 90.0) / 90.0))::int
        )
    )::numeric                                                    AS visibility_score,

    cl.created_at

  FROM creator_listings cl
  JOIN profiles p ON p.id = cl.profile_id
  WHERE cl.visible = true
    AND (auth.uid() IS NULL OR cl.profile_id <> auth.uid())
  ORDER BY
    visibility_score DESC,
    random()
$$;

GRANT EXECUTE ON FUNCTION public.get_weighted_creators() TO authenticated, anon;
