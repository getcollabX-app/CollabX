-- Owner-only bridge for private profile reads.
-- Keeps public.profiles closed to direct authenticated SELECT while allowing
-- the signed-in user to retrieve their own complete row.

create or replace function public.get_my_profile()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(p)
  from public.profiles as p
  where p.id = (select auth.uid())
    and auth.uid() is not null;
$$;

revoke all on function public.get_my_profile() from public, anon, authenticated;
grant execute on function public.get_my_profile() to authenticated;

comment on function public.get_my_profile() is
  'Returns the complete profiles row only for the currently authenticated user.';
