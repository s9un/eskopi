-- COFFEE TYCOON SCHEMA (Schema terisolasi: `lemonade`)
-- Prasyarat:
-- 1. Jalankan `sgun-core/supabase/schema_core.sql` terlebih dahulu (untuk `public.profiles`).
-- 2. Di Supabase Dashboard -> Project Settings -> API -> Exposed schemas, tambahkan `lemonade`.

create schema if not exists lemonade;

create table if not exists lemonade.saves (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  day integer not null default 1,
  beans_balance integer not null default 150,
  reputation numeric not null default 20,
  popularity numeric not null default 15,
  location_id text not null default 'smallstore',
  ingredients jsonb not null default '{"coffee": 12, "milk": 12, "sugar": 16, "cups": 20}'::jsonb,
  recipe jsonb not null default '{"coffee": 2, "milk": 2, "sugar": 2}'::jsonb,
  price_per_cup integer not null default 9,
  upgrades jsonb not null default '[]'::jsonb,
  branches jsonb not null default '{}'::jsonb,
  claimed_tiers jsonb not null default '[]'::jsonb,
  prestige_level integer not null default 0,
  last_active_at timestamptz not null default now(),
  total_cups_sold integer not null default 0,
  total_profit integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table lemonade.saves add column if not exists beans_balance integer not null default 150;
alter table lemonade.saves add column if not exists branches jsonb not null default '{}'::jsonb;
alter table lemonade.saves add column if not exists claimed_tiers jsonb not null default '[]'::jsonb;
alter table lemonade.saves add column if not exists prestige_level integer not null default 0;
alter table lemonade.saves add column if not exists last_active_at timestamptz not null default now();

grant usage on schema lemonade to anon, authenticated, service_role;
grant select, insert, update on lemonade.saves to authenticated;
grant all on all tables in schema lemonade to service_role;

alter table lemonade.saves enable row level security;

drop policy if exists "Users can view own lemonade save" on lemonade.saves;
create policy "Users can view own lemonade save"
  on lemonade.saves for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own lemonade save" on lemonade.saves;
create policy "Users can insert own lemonade save"
  on lemonade.saves for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own lemonade save" on lemonade.saves;
create policy "Users can update own lemonade save"
  on lemonade.saves for update
  using (auth.uid() = user_id);

-- Leaderboard Coffee Tycoon (diurutkan dari BEANS terbanyak & gelas terjual)
drop function if exists lemonade.get_leaderboard();
create or replace function lemonade.get_leaderboard()
returns table (
  username text,
  beans_balance integer,
  day integer,
  total_cups_sold integer,
  reputation numeric
)
language sql
security definer set search_path = lemonade, public
as $$
  select
    p.username,
    s.beans_balance,
    s.day,
    s.total_cups_sold,
    s.reputation
  from public.profiles p
  join lemonade.saves s on s.user_id = p.id
  where p.username is not null
  order by s.beans_balance desc, s.total_cups_sold desc, s.reputation desc
  limit 50;
$$;

grant execute on function lemonade.get_leaderboard() to anon, authenticated;
