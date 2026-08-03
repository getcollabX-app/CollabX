-- Public profile reel projection. Keeps the reels table's restrictive RLS while
-- exposing only display-safe fields to authenticated, non-blocked viewers.
-- Safe to re-run in the Supabase SQL editor.
begin;

create or replace function public.get_public_profile_reels(p_creator_id uuid)
returns table(
  id uuid,
  video_url text,
  thumbnail_url text,
  caption text,
  token_count integer,
  like_count integer,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path=''
as $$
declare
  a uuid:=auth.uid();
begin
  if a is null or p_creator_id is null then
    raise exception 'Not authenticated';
  end if;

  if exists(
    select 1 from public.blocked_users b
     where (b.blocker_id=a and b.blocked_id=p_creator_id)
        or (b.blocker_id=p_creator_id and b.blocked_id=a)
  ) then
    return;
  end if;

  if not exists(
    select 1 from public.creator_listings cl
     where cl.profile_id=p_creator_id and cl.visible is true
  ) then
    return;
  end if;

  return query
  select r.id,r.video_url,r.thumbnail_url,r.caption,r.token_count,r.like_count,r.created_at
    from public.reels r
   where r.creator_id=p_creator_id
   order by r.created_at desc;
end $$;

revoke all on function public.get_public_profile_reels(uuid) from public,anon,authenticated;
grant execute on function public.get_public_profile_reels(uuid) to authenticated;

commit;
