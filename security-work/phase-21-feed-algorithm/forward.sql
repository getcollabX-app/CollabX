-- Phase 21: fix get_reel_feed's non-random "algorithm"
--
-- Root cause (found via live pg_get_functiondef, not the stale repo copy):
-- the function seeded its tiebreak hash from date_trunc('day', now()) — the
-- SAME seed for a given user for the entire calendar day. Combined with
-- `created_at desc` being the dominant sort key ahead of that seed, two
-- fetches seconds apart (e.g. tab away and back) produced the identical
-- top-N in the identical order essentially every time. That's the exact bug
-- reported: "I change tabs and return to the same list of videos and the
-- same video I was on."
--
-- Fix: drop the per-day seed and `created_at desc` as primary sort keys.
-- Replace with a recency BUCKET (last 7 days vs older) plus a per-row
-- random() computed once (in the `typed` CTE, referenced by both the LIMIT
-- cutoff and the final display order so they stay consistent with each
-- other within one call). Reels from the last week are now shuffled among
-- themselves on every fetch instead of walked in strict chronological
-- order; older reels still sort behind them as a fallback bucket, also
-- shuffled among themselves rather than strictly chronological.

create or replace function public.get_reel_feed(p_limit integer default 200)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user uuid := auth.uid();
  v_has_unseen boolean;
  v_rows jsonb;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if p_limit < 1 or p_limit > 500 then raise exception 'invalid limit'; end if;

  with base as (
    select r.id, r.creator_id, r.video_url, r.thumbnail_url, r.caption, r.token_count, r.like_count, r.comment_count, r.created_at,
      r.filter_name, r.text_overlays, r.speed, r.original_volume, r.music_title, r.is_admin_pinned,
      p.display_name, p.avatar_url, p.cx_verified, p.city,
      ab.id boost_id, ab.ends_at boost_ends_at,
      exists(select 1 from public.seen_reels sr where sr.user_id = v_user and sr.reel_id = r.id) is_seen,
      (
        exists(select 1 from public.roster ro where ((ro.fan_id = v_user and ro.creator_id = r.creator_id) or (ro.fan_id = r.creator_id and ro.creator_id = v_user)) and ro.status in ('trial', 'subscribed'))
        or (
          exists(select 1 from public.profile_decisions mine where mine.viewer_id = v_user and mine.target_id = r.creator_id and mine.decision in ('right', 'superlike'))
          and exists(select 1 from public.profile_decisions theirs where theirs.viewer_id = r.creator_id and theirs.target_id = v_user and theirs.decision in ('right', 'superlike'))
        )
      ) is_mutual
    from public.reels r
    join public.profiles p on p.id = r.creator_id
    left join public.active_boosts ab on ab.user_id = r.creator_id and ab.status = 'active' and ab.ends_at > now()
    where r.creator_id <> v_user and nullif(trim(r.video_url), '') is not null
      and not coalesce(p.banned, false) and not coalesce(p.suspended, false)
      and not exists(select 1 from public.blocked_users b where (b.blocker_id = v_user and b.blocked_id = r.creator_id) or (b.blocker_id = r.creator_id and b.blocked_id = v_user))
      and not exists(select 1 from public.profile_decisions d where d.viewer_id = v_user and d.target_id = r.creator_id and d.decision = 'left' and d.updated_at > now() - interval '30 days')
  ) select exists(select 1 from base where not is_seen) into v_has_unseen;

  with base as (
    select r.id, r.creator_id, r.video_url, r.thumbnail_url, r.caption, r.token_count, r.like_count, r.comment_count, r.created_at,
      r.filter_name, r.text_overlays, r.speed, r.original_volume, r.music_title, r.is_admin_pinned,
      p.display_name, p.avatar_url, p.cx_verified, p.city,
      ab.id boost_id, ab.ends_at boost_ends_at,
      exists(select 1 from public.seen_reels sr where sr.user_id = v_user and sr.reel_id = r.id) is_seen,
      (
        exists(select 1 from public.roster ro where ((ro.fan_id = v_user and ro.creator_id = r.creator_id) or (ro.fan_id = r.creator_id and ro.creator_id = v_user)) and ro.status in ('trial', 'subscribed'))
        or (
          exists(select 1 from public.profile_decisions mine where mine.viewer_id = v_user and mine.target_id = r.creator_id and mine.decision in ('right', 'superlike'))
          and exists(select 1 from public.profile_decisions theirs where theirs.viewer_id = r.creator_id and theirs.target_id = v_user and theirs.decision in ('right', 'superlike'))
        )
      ) is_mutual
    from public.reels r
    join public.profiles p on p.id = r.creator_id
    left join public.active_boosts ab on ab.user_id = r.creator_id and ab.status = 'active' and ab.ends_at > now()
    where r.creator_id <> v_user and nullif(trim(r.video_url), '') is not null
      and not coalesce(p.banned, false) and not coalesce(p.suspended, false)
      and not exists(select 1 from public.blocked_users b where (b.blocker_id = v_user and b.blocked_id = r.creator_id) or (b.blocker_id = r.creator_id and b.blocked_id = v_user))
      and not exists(select 1 from public.profile_decisions d where d.viewer_id = v_user and d.target_id = r.creator_id and d.decision = 'left' and d.updated_at > now() - interval '30 days')
  ), boost_ranked as (
    select *, case when boost_id is not null then row_number() over(partition by creator_id order by created_at desc, id) end boost_reel_rank
    from base
  ), typed as (
    select *,
      case
        when is_mutual then 'organic'
        when boost_id is not null and boost_reel_rank <= 3 then 'boost'
        else 'recent'
      end candidate_type,
      -- Computed once here so the LIMIT cutoff below and the final display
      -- order use the exact same shuffle, instead of re-rolling random()
      -- independently in two places and risking the emitted order not
      -- matching what was actually selected.
      random() as rand_key,
      case when created_at > now() - interval '7 days' then 0 else 1 end as recency_bucket
    from boost_ranked
  ), chosen as (
    select * from typed where (not v_has_unseen or not is_seen)
    order by case candidate_type when 'organic' then 0 when 'boost' then 1 else 2 end,
      case when candidate_type = 'organic' then like_count end desc,
      case when candidate_type = 'boost' then boost_ends_at end asc nulls last,
      case when candidate_type = 'recent' and is_admin_pinned then 0 else 1 end,
      recency_bucket,
      rand_key
    limit p_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'creator_id', creator_id, 'video_url', video_url, 'thumbnail_url', thumbnail_url, 'caption', caption,
    'token_count', token_count, 'like_count', like_count, 'comment_count', comment_count, 'created_at', created_at,
    'filter_name', filter_name, 'text_overlays', text_overlays, 'speed', speed, 'original_volume', original_volume, 'music_title', music_title,
    'display_name', display_name, 'avatar_url', avatar_url, 'cx_verified', cx_verified, 'city', city,
    'candidate_type', candidate_type, 'is_seen', is_seen, 'is_boosted', boost_id is not null, 'boost_id', boost_id, 'boost_ends_at', boost_ends_at
  ) order by case candidate_type when 'organic' then 0 when 'boost' then 1 else 2 end,
    case when candidate_type = 'organic' then like_count end desc,
    case when candidate_type = 'boost' then boost_ends_at end asc nulls last,
    case when candidate_type = 'recent' and is_admin_pinned then 0 else 1 end,
    recency_bucket,
    rand_key), '[]'::jsonb)
  into v_rows from chosen;

  return jsonb_build_object('reels', v_rows, 'using_seen_fallback', not v_has_unseen);
end;
$function$;
