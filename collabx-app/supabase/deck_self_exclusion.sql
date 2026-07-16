-- CLASS 2: Server-side self-exclusion for the discover deck RPC.
-- DO NOT RUN IN CI — apply manually via Supabase SQL editor or psql.
-- Uses CREATE OR REPLACE so safe to re-run.
-- Verify after deploy: SELECT * FROM get_weighted_creators() WHERE profile_id = auth.uid();
-- Should return 0 rows.

CREATE OR REPLACE FUNCTION get_weighted_creators()
RETURNS TABLE (
  listing_id    uuid,
  profile_id    uuid,
  categories    text[],
  roster_price  numeric,
  display_name  text,
  city          text,
  base_rate     numeric,
  avatar_url    text,
  available_now boolean,
  is_boosted    boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    cl.id             AS listing_id,
    cl.profile_id,
    cl.categories,
    cl.roster_price,
    p.display_name,
    p.city,
    p.base_rate,
    p.avatar_url,
    p.available_now,
    cl.is_boosted
  FROM creator_listings cl
  JOIN profiles p ON p.id = cl.profile_id
  WHERE cl.visible = true
    AND cl.profile_id != auth.uid()   -- self-exclusion: caller never sees own card
  ORDER BY
    cl.is_boosted DESC,
    random()
$$;
