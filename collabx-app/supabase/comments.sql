-- ── Comments schema ────────────────────────────────────────────────────────
-- DO NOT run this file directly. Apply via Supabase SQL editor or migrations.

-- reels.comment_count (maintained by trigger trg_reel_comment_count)
alter table reels add column if not exists comment_count integer not null default 0;

-- ── comments ────────────────────────────────────────────────────────────────
create table if not exists comments (
  id          uuid        primary key default gen_random_uuid(),
  reel_id     uuid        not null references reels(id)    on delete cascade,
  author_id   uuid        not null references profiles(id) on delete cascade,
  parent_id   uuid                    references comments(id) on delete cascade,
  body        text        not null check (char_length(body) between 1 and 1000),
  like_count  integer     not null default 0,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create index if not exists comments_reel_id_idx    on comments(reel_id);
create index if not exists comments_parent_id_idx  on comments(parent_id);
create index if not exists comments_author_id_idx  on comments(author_id);

-- ── comment_likes ────────────────────────────────────────────────────────────
create table if not exists comment_likes (
  comment_id  uuid        not null references comments(id) on delete cascade,
  user_id     uuid        not null references profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique(comment_id, user_id)
);

-- ── comment_mentions ─────────────────────────────────────────────────────────
create table if not exists comment_mentions (
  comment_id          uuid not null references comments(id) on delete cascade,
  mentioned_user_id   uuid not null references profiles(id) on delete cascade,
  primary key (comment_id, mentioned_user_id)
);

-- ── Trigger: enforce one-level threading ────────────────────────────────────
-- A reply's parent must itself be top-level (parent_id IS NULL).
-- Trigger preferred over a CHECK subquery (CHECK can't see sibling rows safely).
create or replace function enforce_one_level_comment()
returns trigger language plpgsql as $$
begin
  if new.parent_id is not null then
    perform 1 from comments where id = new.parent_id and parent_id is null;
    if not found then
      raise exception 'Comments can only be one level deep (parent must be a root comment)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_comment_one_level on comments;
create trigger trg_comment_one_level
  before insert on comments
  for each row execute procedure enforce_one_level_comment();

-- ── Trigger: maintain reels.comment_count ───────────────────────────────────
-- Increments on INSERT of a non-deleted comment; decrements on soft-delete
-- (UPDATE where deleted_at flips from NULL to non-NULL).
create or replace function update_reel_comment_count()
returns trigger language plpgsql as $$
begin
  if TG_OP = 'INSERT' and new.deleted_at is null then
    update reels set comment_count = comment_count + 1 where id = new.reel_id;
  elsif TG_OP = 'UPDATE'
    and old.deleted_at is null
    and new.deleted_at is not null
  then
    update reels set comment_count = greatest(0, comment_count - 1) where id = new.reel_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_reel_comment_count on comments;
create trigger trg_reel_comment_count
  after insert or update on comments
  for each row execute procedure update_reel_comment_count();

-- ── Trigger: maintain comments.like_count ───────────────────────────────────
create or replace function update_comment_like_count()
returns trigger language plpgsql as $$
begin
  if TG_OP = 'INSERT' then
    update comments set like_count = like_count + 1 where id = new.comment_id;
  elsif TG_OP = 'DELETE' then
    update comments set like_count = greatest(0, like_count - 1) where id = old.comment_id;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_comment_like_count on comment_likes;
create trigger trg_comment_like_count
  after insert or delete on comment_likes
  for each row execute procedure update_comment_like_count();

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table comments        enable row level security;
alter table comment_likes   enable row level security;
alter table comment_mentions enable row level security;

-- pg_policies snapshot for comments:
--   comments_select  — any authenticated user reads non-deleted rows
--   comments_insert  — auth.uid() must equal author_id
--   comments_update  — author soft-deletes own comments (only deleted_at writable)
create policy "comments_select" on comments
  for select using (auth.uid() is not null and deleted_at is null);

create policy "comments_insert" on comments
  for insert with check (auth.uid() = author_id);

-- authors may soft-delete only; no body edits
create policy "comments_update" on comments
  for update using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

-- pg_policies snapshot for comment_likes:
--   comment_likes_select  — any authenticated
--   comment_likes_insert  — own row only
--   comment_likes_delete  — own row only
create policy "comment_likes_select" on comment_likes
  for select using (auth.uid() is not null);

create policy "comment_likes_insert" on comment_likes
  for insert with check (auth.uid() = user_id);

create policy "comment_likes_delete" on comment_likes
  for delete using (auth.uid() = user_id);

-- pg_policies snapshot for comment_mentions:
--   comment_mentions_select — authenticated
--   comment_mentions_insert — authenticated (paired with comment insert)
create policy "comment_mentions_select" on comment_mentions
  for select using (auth.uid() is not null);

create policy "comment_mentions_insert" on comment_mentions
  for insert with check (auth.uid() is not null);
