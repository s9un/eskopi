-- ES KOPI TYCOON SCHEMA (Schema terisolasi: `eskopi`)
-- Prasyarat:
-- 1. Jalankan `sgun-core/supabase/schema_core.sql` terlebih dahulu (untuk `public.profiles`).
-- 2. Di Supabase Dashboard -> Project Settings -> API -> Exposed schemas, tambahkan `eskopi`.

create schema if not exists eskopi;

create table if not exists eskopi.saves (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  day integer not null default 1,
  beans_balance integer not null default 0,
  bcoin_balance integer not null default 150,
  reputation numeric not null default 20,
  popularity numeric not null default 15,
  location_id text not null default 'residential',
  unlocked_locations jsonb not null default '["residential"]'::jsonb,
  active_menu_id text not null default 'kopi-klasik',
  discovered_recipes jsonb not null default '[]'::jsonb,
  ingredients jsonb not null default '{"coffee": 12, "milk": 12, "sugar": 16, "cups": 20}'::jsonb,
  recipe jsonb not null default '{"coffee": 2, "milk": 2, "sugar": 2}'::jsonb,
  price_per_cup integer not null default 9,
  upgrades jsonb not null default '[]'::jsonb,
  upgrade_levels jsonb not null default '{}'::jsonb,
  branches jsonb not null default '{}'::jsonb,
  claimed_tiers jsonb not null default '[]'::jsonb,
  claimed_achievements jsonb not null default '[]'::jsonb,
  prestige_level integer not null default 0,
  pro_barista_until_day integer not null default 0,
  income_boost_until timestamptz,
  rush_until_day integer not null default 0,
  rush_multiplier integer not null default 1,
  rush_cooldown_until_day integer not null default 0,
  daily_streak integer not null default 0,
  last_checkin_date date,
  daily_state jsonb not null default '{}'::jsonb,
  last_active_at timestamptz not null default now(),
  total_cups_sold integer not null default 0,
  total_profit integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Migrasi otomatis kolom `bcoin_balance` pada instalasi lama `eskopi.saves` (aman saat dry run baru)
do $$
declare
  had_bcoin boolean;
begin
  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'eskopi'
      and table_name = 'saves'
      and column_name = 'bcoin_balance'
  ) into had_bcoin;

  if not had_bcoin then
    alter table eskopi.saves add column bcoin_balance integer not null default 150;

    update eskopi.saves s
    set
      bcoin_balance = greatest(150, coalesce(s.beans_balance, 150)),
      beans_balance = least(
        greatest(0, coalesce(s.beans_balance, 0)),
        coalesce((
          select sum(t.tokens_added)::integer
          from public.saweria_transactions t
          where t.game_id = 'eskopi' and t.user_id = s.user_id
        ), 0)
      );
  end if;
end;
$$;

alter table eskopi.saves add column if not exists beans_balance integer not null default 0;
alter table eskopi.saves add column if not exists bcoin_balance integer not null default 150;
alter table eskopi.saves add column if not exists unlocked_locations jsonb not null default '["residential"]'::jsonb;
alter table eskopi.saves add column if not exists active_menu_id text not null default 'kopi-klasik';
alter table eskopi.saves add column if not exists discovered_recipes jsonb not null default '[]'::jsonb;
alter table eskopi.saves add column if not exists upgrade_levels jsonb not null default '{}'::jsonb;
alter table eskopi.saves add column if not exists branches jsonb not null default '{}'::jsonb;
alter table eskopi.saves add column if not exists claimed_tiers jsonb not null default '[]'::jsonb;
alter table eskopi.saves add column if not exists claimed_achievements jsonb not null default '[]'::jsonb;
alter table eskopi.saves add column if not exists prestige_level integer not null default 0;
alter table eskopi.saves add column if not exists pro_barista_until_day integer not null default 0;
alter table eskopi.saves add column if not exists income_boost_until timestamptz;
alter table eskopi.saves add column if not exists rush_until_day integer not null default 0;
alter table eskopi.saves add column if not exists rush_multiplier integer not null default 1;
alter table eskopi.saves add column if not exists rush_cooldown_until_day integer not null default 0;
alter table eskopi.saves add column if not exists daily_streak integer not null default 0;
alter table eskopi.saves add column if not exists last_checkin_date date;
alter table eskopi.saves add column if not exists daily_state jsonb not null default '{}'::jsonb;
alter table eskopi.saves add column if not exists last_active_at timestamptz not null default now();

-- Migrasi lokasi lama `roadside` -> `smallstore`
update eskopi.saves
set location_id = 'smallstore'
where location_id = 'roadside';

grant usage on schema eskopi to anon, authenticated, service_role;
grant select, insert, update on eskopi.saves to authenticated;
grant all on all tables in schema eskopi to service_role;

alter table eskopi.saves enable row level security;

drop policy if exists "Users can view own eskopi save" on eskopi.saves;
create policy "Users can view own eskopi save"
  on eskopi.saves for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own eskopi save" on eskopi.saves;
create policy "Users can insert own eskopi save"
  on eskopi.saves for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own eskopi save" on eskopi.saves;
create policy "Users can update own eskopi save"
  on eskopi.saves for update
  using (auth.uid() = user_id);

-- Leaderboard Es Kopi (diurutkan dari BCoin terbanyak & gelas terjual)
drop function if exists eskopi.get_leaderboard();
create or replace function eskopi.get_leaderboard()
returns table (
  username text,
  bcoin_balance integer,
  day integer,
  total_cups_sold integer,
  reputation numeric
)
language sql
security definer set search_path = eskopi, public
as $$
  select
    p.username,
    s.bcoin_balance,
    s.day,
    s.total_cups_sold,
    s.reputation
  from public.profiles p
  join eskopi.saves s on s.user_id = p.id
  where p.username is not null
  order by s.bcoin_balance desc, s.total_cups_sold desc, s.reputation desc
  limit 50;
$$;

grant execute on function eskopi.get_leaderboard() to anon, authenticated;
