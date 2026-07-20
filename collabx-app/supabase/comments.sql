-- ── Comments triggers REPAIR ────────────────────────────────────────────────
-- Tables + policies already applied. This re-applies ONLY the functions and
-- triggers, which verification showed are missing. Run as ONE query in the
-- Supabase SQL editor. If any statement errors, stop and paste the error.

-- ── Function + trigger: one-level threading ─────────────────────────────────
create or replace function enforce_one_level_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.parent_id is not null then
    perform 1 from comments
      where id = new.parent_id
        and parent_id is null
        and deleted_at is null;
    if not found then
      raise exception 'Replies must target a non-deleted root comment (one level deep only)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_comment_one_level on comments;
create trigger trg_comment_one_level
  before insert on comments
  for each row execute procedure enforce_one_level_comment();

-- ── Function + trigger: soft-delete-only updates ────────────────────────────
create or replace function comments_soft_delete_only()
returns trigger
language plpgsql
as $$
begin
  if new.body       is distinct from old.body
  or new.like_count is distinct from old.like_count
  or new.reel_id    is distinct from old.reel_id
  or new.parent_id  is distinct from old.parent_id
  or new.author_id  is distinct from old.author_id
  or new.created_at is distinct from old.created_at
  or new.id         is distinct from old.id
  then
    raise exception 'Comments cannot be edited; only soft delete is permitted';
  end if;

  if old.deleted_at is not null and new.deleted_at is distinct from old.deleted_at then
    raise exception 'Comments cannot be undeleted or have deleted_at rewritten';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_comments_soft_delete_only on comments;
create trigger trg_comments_soft_delete_only
  before update on comments
  for each row execute procedure comments_soft_delete_only();

-- ── Function + trigger: reels.comment_count ─────────────────────────────────
create or replace function update_reel_comment_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' and new.deleted_at is null then
    update reels set comment_count = comment_count + 1 where id = new.reel_id;
    return new;
  elsif TG_OP = 'UPDATE'
    and old.deleted_at is null
    and new.deleted_at is not null
  then
    update reels set comment_count = greatest(0, comment_count - 1) where id = new.reel_id;
    return new;
  elsif TG_OP = 'DELETE' and old.deleted_at is null then
    update reels set comment_count = greatest(0, comment_count - 1) where id = old.reel_id;
    return old;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_reel_comment_count on comments;
create trigger trg_reel_comment_count
  after insert or update or delete on comments
  for each row execute procedure update_reel_comment_count();

-- ── Function + trigger: comments.like_count ─────────────────────────────────
create or replace function update_comment_like_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    update comments set like_count = like_count + 1 where id = new.comment_id;
    return new;
  elsif TG_OP = 'DELETE' then
    update comments set like_count = greatest(0, like_count - 1) where id = old.comment_id;
    return old;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_comment_like_count on comment_likes;
create trigger trg_comment_like_count
  after insert or delete on comment_likes
  for each row execute procedure update_comment_like_count();

-- ── VERIFY (run after the above; expected results in comments) ──────────────
-- Expect 4 rows: trg_comment_one_level, trg_comments_soft_delete_only,
--                trg_reel_comment_count, trg_comment_like_count
select tgname from pg_trigger
where tgrelid in ('comments'::regclass, 'comment_likes'::regclass)
  and not tgisinternal;

-- Expect 4 rows; prosecdef = true for all except comments_soft_delete_only
select p.proname, p.prosecdef
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('enforce_one_level_comment','update_reel_comment_count',
                    'update_comment_like_count','comments_soft_delete_only');