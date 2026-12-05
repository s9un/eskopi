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

-- Proteksi Anti-Cheat & Sanity Guard di level PostgreSQL Trigger
-- Browser tidak dapat memodifikasi `beans_balance`, `daily_streak`, `last_checkin_date`,
-- atau `claimed_achievements` secara langsung; wajib melalui RPC server resmi / service_role.
drop function if exists eskopi.guard_saves_mutation() cascade;
create or replace function eskopi.guard_saves_mutation()
returns trigger
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  is_trusted boolean :=
    auth.role() = 'service_role'
    or current_setting('eskopi.trusted_rpc', true) = '1';
  max_bcoin_allowed integer;
begin
  if is_trusted then
    return new;
  end if;

  -- Clamp nilai dasar agar tetap wajar
  new.reputation := greatest(5, least(100, coalesce(new.reputation, 20)));
  new.popularity := greatest(5, least(100, coalesce(new.popularity, 15)));
  new.price_per_cup := greatest(2, least(120, coalesce(new.price_per_cup, 9)));
  new.bcoin_balance := greatest(0, coalesce(new.bcoin_balance, 150));

  if tg_op = 'INSERT' then
    -- User baru tidak bisa menyuntikkan BEANS/Prestige/Achievement lewat INSERT client
    new.beans_balance := 0;
    new.prestige_level := 0;
    new.claimed_achievements := '[]'::jsonb;
    new.daily_streak := 0;
    new.last_checkin_date := null;
    new.pro_barista_until_day := 0;
    new.income_boost_until := null;
    return new;
  end if;

  -- Kunci kolom sensitif saat UPDATE langsung dari client
  new.beans_balance := old.beans_balance;
  new.daily_streak := old.daily_streak;
  new.last_checkin_date := old.last_checkin_date;
  new.claimed_achievements := old.claimed_achievements;
  new.pro_barista_until_day := old.pro_barista_until_day;
  new.income_boost_until := old.income_boost_until;

  -- Validasi Prestige: hanya boleh naik +1 jika Tier 6 sudah diklaim
  if new.prestige_level < old.prestige_level then
    raise exception 'Invalid prestige downgrade';
  end if;
  if new.prestige_level > old.prestige_level then
    if new.prestige_level <> old.prestige_level + 1
       or not (coalesce(old.claimed_tiers, '[]'::jsonb) @> '[6]'::jsonb) then
      raise exception 'Prestige tidak valid sebelum Tier 6 selesai';
    end if;
  end if;

  -- Validasi total penjualan tidak boleh turun atau melonjak ekstrem dalam 1 request
  if new.total_cups_sold < old.total_cups_sold then
    raise exception 'Invalid total_cups_sold decrease';
  end if;
  if new.total_cups_sold - old.total_cups_sold > 2500 then
    raise exception 'Lonjakan total_cups_sold mencurigakan';
  end if;

  -- Validasi lonjakan BCoin wajar per request (mengakomodasi offline 13 jam + Tier 6)
  max_bcoin_allowed := greatest(2000000, old.bcoin_balance * 3 + 500000);
  if new.bcoin_balance > max_bcoin_allowed then
    raise exception 'Lonjakan bcoin_balance mencurigakan';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_eskopi_guard_saves on eskopi.saves;
create trigger trg_eskopi_guard_saves
  before insert or update on eskopi.saves
  for each row execute function eskopi.guard_saves_mutation();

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

-- RPC Server Resmi: Belanja menggunakan BEANS (convert / income_boost / mega_rush / pro_barista)
drop function if exists eskopi.spend_beans(text, integer);
create or replace function eskopi.spend_beans(action_type text, amount integer default 0)
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  s record;
  cost integer := 0;
  new_bcoin integer;
  new_income_until timestamptz;
  new_rush_until integer;
  new_rush_mult integer;
  new_barista_until integer;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  new_bcoin := s.bcoin_balance;
  new_income_until := s.income_boost_until;
  new_rush_until := s.rush_until_day;
  new_rush_mult := s.rush_multiplier;
  new_barista_until := s.pro_barista_until_day;

  if action_type = 'convert' then
    if amount not in (10, 50, 100, 500) then
      raise exception 'Paket konversi tidak valid';
    end if;
    cost := amount;
    new_bcoin := s.bcoin_balance + (amount * 10);
  elsif action_type = 'income_boost' then
    if s.income_boost_until is not null and s.income_boost_until > now() then
      raise exception 'Turbo Pendapatan 2x masih aktif';
    end if;
    cost := 25;
    new_income_until := now() + interval '5 minutes';
  elsif action_type = 'mega_rush' then
    if s.rush_until_day >= s.day and s.rush_multiplier > 1 then
      raise exception 'Rush Hour masih aktif';
    end if;
    cost := 10;
    new_rush_until := s.day + 2;
    new_rush_mult := 4;
  elsif action_type = 'pro_barista' then
    if s.pro_barista_until_day >= s.day then
      raise exception 'Barista Profesional masih aktif';
    end if;
    cost := 20;
    new_barista_until := s.day + 179;
  else
    raise exception 'Aksi BEANS tidak dikenal';
  end if;

  if s.beans_balance < cost then
    raise exception 'Saldo BEANS tidak cukup';
  end if;

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    beans_balance = s.beans_balance - cost,
    bcoin_balance = new_bcoin,
    income_boost_until = new_income_until,
    rush_until_day = new_rush_until,
    rush_multiplier = new_rush_mult,
    pro_barista_until_day = new_barista_until,
    updated_at = now()
  where user_id = uid
  returning * into s;

  return jsonb_build_object(
    'beans_balance', s.beans_balance,
    'bcoin_balance', s.bcoin_balance,
    'income_boost_until', s.income_boost_until,
    'rush_until_day', s.rush_until_day,
    'rush_multiplier', s.rush_multiplier,
    'pro_barista_until_day', s.pro_barista_until_day
  );
end;
$$;

-- RPC Server Resmi: Absen Harian (Streak 7 Hari, Reset 00:00 WIB)
drop function if exists eskopi.claim_daily_checkin();
create or replace function eskopi.claim_daily_checkin()
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  today_wib date := (now() at time zone 'Asia/Jakarta')::date;
  yesterday_wib date := today_wib - 1;
  s record;
  eff_streak integer;
  next_day integer;
  base_bcoins integer[] := array[150, 300, 500, 800, 1200, 2000, 3500];
  loc_lvl integer;
  bcoin_gain integer;
  beans_gain integer;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  if s.last_checkin_date = today_wib then
    raise exception 'Sudah absen hari ini';
  end if;

  eff_streak := case
    when s.last_checkin_date = yesterday_wib then coalesce(s.daily_streak, 0)
    else 0
  end;
  next_day := (eff_streak % 7) + 1;

  loc_lvl := case s.location_id
    when 'residential' then 1
    when 'park' then 2
    when 'office' then 3
    when 'mall' then 4
    when 'smallstore' then 5
    when 'bigstore' then 6
    else 1
  end;

  bcoin_gain := round(base_bcoins[next_day] * loc_lvl * (1 + coalesce(s.prestige_level, 0) * 0.5))::integer;
  beans_gain := case when next_day = 7 then 5 else 0 end;

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    bcoin_balance = s.bcoin_balance + bcoin_gain,
    beans_balance = s.beans_balance + beans_gain,
    daily_streak = eff_streak + 1,
    last_checkin_date = today_wib,
    updated_at = now()
  where user_id = uid
  returning * into s;

  return jsonb_build_object(
    'beans_balance', s.beans_balance,
    'bcoin_balance', s.bcoin_balance,
    'daily_streak', s.daily_streak,
    'last_checkin_date', s.last_checkin_date,
    'bcoin_gain', bcoin_gain,
    'beans_gain', beans_gain
  );
end;
$$;

-- RPC Server Resmi: Bonus Sapu Bersih Misi Harian (+2 BEANS)
drop function if exists eskopi.claim_daily_bonus();
create or replace function eskopi.claim_daily_bonus()
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  today_text text := to_char((now() at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD');
  s record;
  ds jsonb;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  ds := coalesce(s.daily_state, '{}'::jsonb);
  if (ds ->> 'date') <> today_text then
    raise exception 'Misi harian belum selesai hari ini';
  end if;
  if coalesce((ds ->> 'bonusClaimed')::boolean, false) then
    raise exception 'Bonus harian sudah diklaim';
  end if;
  if jsonb_array_length(coalesce(ds -> 'claimedIds', '[]'::jsonb)) < 3 then
    raise exception 'Selesaikan dan klaim 3 misi harian terlebih dahulu';
  end if;

  ds := jsonb_set(ds, '{bonusClaimed}', 'true'::jsonb);
  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    beans_balance = s.beans_balance + 2,
    daily_state = ds,
    updated_at = now()
  where user_id = uid
  returning * into s;

  return jsonb_build_object(
    'beans_balance', s.beans_balance,
    'daily_state', s.daily_state
  );
end;
$$;

-- RPC Server Resmi: Klaim Prestasi Permanen
drop function if exists eskopi.claim_achievement(text);
create or replace function eskopi.claim_achievement(ach_id text)
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  s record;
  reward integer := 0;
  met boolean := false;
  upg_keys text[] := array['espresso', 'promo', 'cooler', 'canopy'];
  br_keys text[] := array['residential', 'park', 'office', 'mall', 'smallstore', 'bigstore'];
  k text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  if coalesce(s.claimed_achievements, '[]'::jsonb) @> to_jsonb(ach_id) then
    raise exception 'Prestasi sudah diklaim';
  end if;

  if ach_id = 'cups-10k' then
    met := s.total_cups_sold >= 10000;
    reward := 5;
  elsif ach_id = 'cups-100k' then
    met := s.total_cups_sold >= 100000;
    reward := 15;
  elsif ach_id = 'cups-1m' then
    met := s.total_cups_sold >= 1000000;
    reward := 50;
  elsif ach_id = 'secret-all' then
    met := jsonb_array_length(coalesce(s.discovered_recipes, '[]'::jsonb)) >= 5;
    reward := 10;
  elsif ach_id = 'upgrade-all-max' then
    met := true;
    foreach k in array upg_keys loop
      if coalesce((s.upgrade_levels ->> k)::integer, 0) < 10 then
        met := false;
      end if;
    end loop;
    reward := 20;
  elsif ach_id = 'branch-all-max' then
    met := true;
    foreach k in array br_keys loop
      if coalesce((s.branches ->> k)::integer, 0) < 10 then
        met := false;
      end if;
    end loop;
    reward := 30;
  elsif ach_id = 'prestige-1' then
    met := s.prestige_level >= 1;
    reward := 10;
  elsif ach_id = 'prestige-5' then
    met := s.prestige_level >= 5;
    reward := 40;
  else
    raise exception 'ID prestasi tidak valid';
  end if;

  if not met then
    raise exception 'Syarat prestasi belum terpenuhi';
  end if;

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    beans_balance = s.beans_balance + reward,
    claimed_achievements = coalesce(s.claimed_achievements, '[]'::jsonb) || to_jsonb(ach_id),
    updated_at = now()
  where user_id = uid
  returning * into s;

  return jsonb_build_object(
    'beans_balance', s.beans_balance,
    'claimed_achievements', s.claimed_achievements,
    'reward', reward
  );
end;
$$;

grant execute on function eskopi.spend_beans(text, integer) to authenticated;
grant execute on function eskopi.claim_daily_checkin() to authenticated;
grant execute on function eskopi.claim_daily_bonus() to authenticated;
grant execute on function eskopi.claim_achievement(text) to authenticated;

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
