-- Durable, per-account onboarding completion. Safe to re-run.
begin;

alter table public.profiles
  add column if not exists onboarding_tour_completed boolean not null default false;

commit;
