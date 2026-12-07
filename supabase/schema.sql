-- ES KOPI TYCOON SCHEMA (Schema terisolasi: `eskopi`)
-- Prasyarat:
-- 1. Jalankan `sgun-core/supabase/schema_core.sql` terlebih dahulu (untuk `public.profiles`).
-- 2. Di Supabase Dashboard -> Project Settings -> API -> Exposed schemas, tambahkan `eskopi`.

create schema if not exists eskopi;

create table if not exists eskopi.saves (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  day integer not null default 1,
  beans_balance integer not null default 0,
  bcoin_balance bigint not null default 150,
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
  total_cups_sold bigint not null default 0,
  total_profit bigint not null default 0,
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
  max_bcoin_allowed bigint;
  max_cups_allowed bigint;
  elapsed_sec numeric;
  prestige_mult numeric;
  loc_base_per_min numeric;
  branch_max_per_min numeric;
  old_upg_sum integer := 0;
  new_upg_sum integer := 0;
  old_br_sum integer := 0;
  new_br_sum integer := 0;
  k text;
  v integer;
  required_cups bigint;
  required_rep numeric;
  min_spent_cost bigint := 0;
  eff_old_rush integer;
  today_wib_text text := to_char((now() at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD');
begin
  if is_trusted then
    return new;
  end if;

  -- Clamp nilai dasar agar tetap wajar
  new.reputation := greatest(5, least(100, coalesce(new.reputation, 20)));
  new.popularity := greatest(5, least(100, coalesce(new.popularity, 15)));
  new.price_per_cup := greatest(2, least(120, coalesce(new.price_per_cup, 9)));
  new.bcoin_balance := greatest(0, coalesce(new.bcoin_balance, 150));
  new.day := greatest(1, coalesce(new.day, 1));
  new.updated_at := now();

  if tg_op = 'INSERT' then
    -- User baru tidak bisa menyuntikkan saldo/progres/BEANS/Prestige/Achievement lewat INSERT client
    new.beans_balance := 0;
    new.bcoin_balance := 150;
    new.total_cups_sold := 0;
    new.total_profit := 0;
    new.location_id := 'residential';
    new.unlocked_locations := '["residential"]'::jsonb;
    new.active_menu_id := 'kopi-klasik';
    new.upgrade_levels := '{}'::jsonb;
    new.upgrades := '[]'::jsonb;
    new.branches := '{}'::jsonb;
    new.discovered_recipes := '[]'::jsonb;
    new.day := 1;
    new.prestige_level := 0;
    new.claimed_achievements := '[]'::jsonb;
    new.claimed_tiers := '[]'::jsonb;
    new.daily_streak := 0;
    new.last_checkin_date := null;
    new.pro_barista_until_day := 0;
    new.income_boost_until := null;
    new.rush_until_day := 0;
    new.rush_multiplier := 1;
    new.rush_cooldown_until_day := 0;
    new.daily_state := '{}'::jsonb;
    new.last_active_at := now();
    return new;
  end if;

  -- Kunci kolom sensitif & ekonomi saat UPDATE langsung dari client (wajib lewat RPC server)
  new.beans_balance := old.beans_balance;
  new.daily_streak := old.daily_streak;
  new.last_checkin_date := old.last_checkin_date;
  new.claimed_achievements := old.claimed_achievements;
  new.claimed_tiers := old.claimed_tiers;
  new.prestige_level := old.prestige_level;
  new.pro_barista_until_day := old.pro_barista_until_day;
  new.income_boost_until := old.income_boost_until;
  new.unlocked_locations := old.unlocked_locations;
  new.upgrades := old.upgrades;
  new.upgrade_levels := old.upgrade_levels;
  new.branches := old.branches;

  elapsed_sec := greatest(0.1, least(46800, extract(epoch from (now() - coalesce(old.updated_at, now())))::numeric));

  if elapsed_sec < 0.8 and (
    new.total_cups_sold > old.total_cups_sold
    or (new.bcoin_balance > old.bcoin_balance
        and jsonb_array_length(coalesce(new.daily_state -> 'claimedIds', '[]'::jsonb))
            <= jsonb_array_length(coalesce(old.daily_state -> 'claimedIds', '[]'::jsonb)))
    or new.reputation > old.reputation
  ) then
    raise exception 'Terlalu banyak permintaan dalam waktu singkat';
  end if;

  -- Validasi day & rush booster
  if new.day < old.day then
    raise exception 'Invalid day downgrade';
  end if;
  if new.day > old.day + greatest(1, ceil(elapsed_sec / 120.0)::integer + 1) then
    raise exception 'Lonjakan day mencurigakan';
  end if;
  if coalesce(new.rush_multiplier, 1) not in (1, 2, 4) then
    raise exception 'Nilai rush_multiplier tidak valid';
  end if;
  eff_old_rush := case
    when coalesce(old.rush_multiplier, 1) = 4 and coalesce(old.rush_until_day, 0) < new.day then 1
    else coalesce(old.rush_multiplier, 1)
  end;
  if coalesce(new.rush_multiplier, 1) > 2 and new.rush_multiplier is distinct from old.rush_multiplier then
    raise exception 'Mega Rush 4x hanya dapat diaktifkan lewat RPC spend_beans';
  end if;
  if eff_old_rush = 4 and coalesce(new.rush_multiplier, 1) = 2 then
    raise exception 'Tidak dapat menurunkan Mega Rush 4x menjadi 2x';
  end if;
  if eff_old_rush = 4 and coalesce(new.rush_until_day, 0) > coalesce(old.rush_until_day, 0) then
    raise exception 'Perpanjangan Mega Rush 4x hanya lewat RPC spend_beans';
  end if;
  if eff_old_rush = 2 and coalesce(new.rush_multiplier, 1) = 2
     and coalesce(new.rush_until_day, 0) > coalesce(old.rush_until_day, 0) then
    raise exception 'Perpanjangan Rush Hour 2x gratis tidak valid';
  end if;
  if coalesce(new.rush_multiplier, 1) = 2 and eff_old_rush = 1 then
    if new.day < coalesce(old.rush_cooldown_until_day, 0) then
      raise exception 'Rush Hour masih dalam masa cooldown';
    end if;
    if coalesce(new.rush_until_day, new.day) > new.day then
      raise exception 'Durasi Rush Hour 2x gratis maksimal 1 hari';
    end if;
    new.rush_cooldown_until_day := coalesce(new.rush_until_day, new.day) + 3;
  elsif coalesce(new.rush_multiplier, 1) = 1 then
    new.rush_cooldown_until_day := greatest(coalesce(old.rush_cooldown_until_day, 0), coalesce(new.rush_cooldown_until_day, 0));
  end if;

  -- Batasi lonjakan reputasi per sync dan wajib ada penjualan gelas baru
  if new.reputation > coalesce(old.reputation, 20) then
    if new.total_cups_sold <= old.total_cups_sold then
      new.reputation := old.reputation;
    elsif new.reputation > coalesce(old.reputation, 20) + greatest(1, ceil(elapsed_sec * 1.0)) then
      new.reputation := least(100, coalesce(old.reputation, 20) + greatest(1, ceil(elapsed_sec * 1.0)));
    end if;
  end if;

  -- Validasi active_menu_id terhadap unlocked_locations & gate lokasi
  if coalesce(new.active_menu_id, 'kopi-klasik') not in ('kopi-klasik', 'gula-aren', 'caramel-macchiato', 'cold-brew', 'matcha-espresso') then
    raise exception 'Menu kopi tidak valid';
  end if;
  k := case coalesce(new.active_menu_id, 'kopi-klasik')
    when 'matcha-espresso' then 'smallstore'
    when 'cold-brew' then 'mall'
    when 'caramel-macchiato' then 'office'
    when 'gula-aren' then 'park'
    else 'residential'
  end;
  if not (coalesce(new.unlocked_locations, '["residential"]'::jsonb) ? k) then
    raise exception 'Lokasi untuk menu % belum terbuka', new.active_menu_id;
  end if;
  required_cups := case coalesce(new.active_menu_id, 'kopi-klasik')
    when 'matcha-espresso' then 20000
    when 'cold-brew' then 6000
    when 'caramel-macchiato' then 1500
    when 'gula-aren' then 250
    else 0
  end;
  if coalesce(new.total_cups_sold, 0) < required_cups then
    raise exception 'Menu % belum terbuka', new.active_menu_id;
  end if;

  -- Validasi location_id harus termasuk dalam unlocked_locations (milik user)
  if not (coalesce(old.unlocked_locations, '["residential"]'::jsonb) ? coalesce(new.location_id, 'residential')) then
    raise exception 'Lokasi aktif belum terbuka';
  end if;

  -- Validasi discovered_recipes (harus ID menu valid & unik, maks 5, maks +1 per sync)
  if jsonb_array_length(coalesce(new.discovered_recipes, '[]'::jsonb)) > 5
     or jsonb_array_length(coalesce(new.discovered_recipes, '[]'::jsonb))
        > jsonb_array_length(coalesce(old.discovered_recipes, '[]'::jsonb)) + 1 then
    raise exception 'Lonjakan discovered_recipes mencurigakan';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(coalesce(new.discovered_recipes, '[]'::jsonb)) as elem
    where elem not in ('kopi-klasik', 'gula-aren', 'caramel-macchiato', 'cold-brew', 'matcha-espresso')
  ) or (select count(distinct elem) from jsonb_array_elements_text(coalesce(new.discovered_recipes, '[]'::jsonb)) as elem)
       <> jsonb_array_length(coalesce(new.discovered_recipes, '[]'::jsonb)) then
    raise exception 'Data discovered_recipes tidak valid';
  end if;
  if jsonb_array_length(coalesce(new.discovered_recipes, '[]'::jsonb))
     > jsonb_array_length(coalesce(old.discovered_recipes, '[]'::jsonb))
     and coalesce(new.total_cups_sold, 0) < 10 then
    raise exception 'Belum memenuhi syarat penjualan untuk resep rahasia';
  end if;

  -- Kunci status bonusClaimed, claimedIds, & upgrades pada daily_state (wajib lewat RPC)
  if new.daily_state is not null and new.daily_state <> '{}'::jsonb then
    new.daily_state := jsonb_set(new.daily_state, '{date}', to_jsonb(today_wib_text));
    if (old.daily_state ->> 'date') = today_wib_text then
      new.daily_state := jsonb_set(new.daily_state, '{claimedIds}', coalesce(old.daily_state -> 'claimedIds', '[]'::jsonb));
      new.daily_state := jsonb_set(new.daily_state, '{upgrades}', to_jsonb(coalesce((old.daily_state ->> 'upgrades')::integer, 0)));
      if coalesce((new.daily_state ->> 'taps')::integer, 0)
         > coalesce((old.daily_state ->> 'taps')::integer, 0) + ceil(elapsed_sec * 15)::integer then
        new.daily_state := jsonb_set(
          new.daily_state,
          '{taps}',
          to_jsonb(coalesce((old.daily_state ->> 'taps')::integer, 0) + ceil(elapsed_sec * 15)::integer)
        );
      end if;
      if coalesce((new.daily_state ->> 'cups')::integer, 0)
         > coalesce((old.daily_state ->> 'cups')::integer, 0) + (new.total_cups_sold - old.total_cups_sold) then
        new.daily_state := jsonb_set(
          new.daily_state,
          '{cups}',
          to_jsonb(coalesce((old.daily_state ->> 'cups')::integer, 0) + (new.total_cups_sold - old.total_cups_sold))
        );
      end if;
    else
      new.daily_state := jsonb_set(new.daily_state, '{claimedIds}', '[]'::jsonb);
      new.daily_state := jsonb_set(new.daily_state, '{upgrades}', '0'::jsonb);
      if coalesce((new.daily_state ->> 'taps')::integer, 0) > ceil(elapsed_sec * 15)::integer then
        new.daily_state := jsonb_set(new.daily_state, '{taps}', to_jsonb(ceil(elapsed_sec * 15)::integer));
      end if;
      if coalesce((new.daily_state ->> 'cups')::integer, 0) > (new.total_cups_sold - old.total_cups_sold) then
        new.daily_state := jsonb_set(new.daily_state, '{cups}', to_jsonb(new.total_cups_sold - old.total_cups_sold));
      end if;
    end if;
    if (old.daily_state ->> 'date') = today_wib_text
       and coalesce((old.daily_state ->> 'bonusClaimed')::boolean, false) then
      new.daily_state := jsonb_set(new.daily_state, '{bonusClaimed}', 'true'::jsonb);
    else
      new.daily_state := jsonb_set(new.daily_state, '{bonusClaimed}', 'false'::jsonb);
    end if;
  end if;

  -- Cegah manipulasi last_active_at ke masa lalu yang jauh untuk offline earnings
  new.last_active_at := least(
    now(),
    greatest(
      coalesce(old.last_active_at, now() - interval '13 hours'),
      coalesce(new.last_active_at, now())
    )
  );

  -- Validasi lonjakan total_cups_sold & bcoin_balance berbasis elapsed time ketat
  -- (claimed_tiers & prestige_level dikunci ke RPC claim_tier() & perform_prestige())
  if new.total_cups_sold < old.total_cups_sold then
    raise exception 'Invalid total_cups_sold decrease';
  end if;

  max_cups_allowed := old.total_cups_sold
    + ceil(160 * (elapsed_sec / 60.0))::bigint
    + (case when elapsed_sec >= 5 then 10 else 0 end);
  if new.total_cups_sold > max_cups_allowed then
    raise exception 'Lonjakan total_cups_sold mencurigakan';
  end if;

  prestige_mult := 1 + coalesce(old.prestige_level, 0) * 0.5;
  loc_base_per_min := case coalesce(old.location_id, 'residential')
    when 'bigstore' then 10000
    when 'smallstore' then 6500
    when 'mall' then 4000
    when 'office' then 2400
    when 'park' then 1400
    else 800
  end;
  select coalesce(sum(
    greatest(0, least(10, coalesce(value::integer, 0))) * (
      case key
        when 'bigstore' then 2200
        when 'smallstore' then 1250
        when 'mall' then 500
        when 'office' then 180
        when 'park' then 55
        when 'residential' then 15
        else 0
      end
    )
  ), 0) into branch_max_per_min
  from jsonb_each_text(coalesce(old.branches, '{}'::jsonb));

  max_bcoin_allowed := old.bcoin_balance
    + ceil((loc_base_per_min + branch_max_per_min) * prestige_mult * 8 * (elapsed_sec / 60.0))::bigint
    + (case when elapsed_sec >= 5 and new.total_cups_sold > old.total_cups_sold then 500 else 0 end);
  if new.bcoin_balance > max_bcoin_allowed then
    raise exception 'Lonjakan bcoin_balance mencurigakan';
  end if;

  -- Batasi total_profit agar tidak bisa dimanipulasi melampaui batas pendapatan wajar
  if coalesce(new.total_profit, 0) < coalesce(old.total_profit, 0) then
    new.total_profit := coalesce(old.total_profit, 0);
  elsif coalesce(new.total_profit, 0) > coalesce(old.total_profit, 0) + (max_bcoin_allowed - old.bcoin_balance) then
    new.total_profit := coalesce(old.total_profit, 0) + greatest(0, max_bcoin_allowed - old.bcoin_balance);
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
  new_bcoin bigint;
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
    if amount is null or amount not in (10, 50, 100, 500) then
      raise exception 'Paket konversi tidak valid';
    end if;
    cost := amount;
    new_bcoin := s.bcoin_balance + round(
      amount * 10
      * (case coalesce(s.location_id, 'residential')
          when 'bigstore' then 120
          when 'smallstore' then 50
          when 'mall' then 20
          when 'office' then 8
          when 'park' then 3
          else 1
        end)
      * (1 + coalesce(s.prestige_level, 0) * 0.5)
    )::bigint;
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
  if coalesce(ds ->> 'date', '') <> today_text then
    raise exception 'Misi harian belum selesai hari ini';
  end if;
  if coalesce((ds ->> 'bonusClaimed')::boolean, false) then
    raise exception 'Bonus harian sudah diklaim';
  end if;
  if (select count(distinct elem) from jsonb_array_elements_text(coalesce(ds -> 'claimedIds', '[]'::jsonb)) as elem where elem in ('cups', 'taps', 'upgrades')) < 3 then
    raise exception 'Selesaikan dan klaim 3 misi harian yang valid terlebih dahulu';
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

revoke all on function eskopi.spend_beans(text, integer) from public;
revoke all on function eskopi.claim_daily_checkin() from public;
revoke all on function eskopi.claim_daily_bonus() from public;
revoke all on function eskopi.claim_achievement(text) from public;

grant execute on function eskopi.spend_beans(text, integer) to authenticated;
grant execute on function eskopi.claim_daily_checkin() to authenticated;
grant execute on function eskopi.claim_daily_bonus() to authenticated;
grant execute on function eskopi.claim_achievement(text) to authenticated;

-- RPC Server Resmi: Klaim Tier Karier (validasi syarat & reward di server)
drop function if exists eskopi.claim_tier(integer);
create or replace function eskopi.claim_tier(tier_num integer)
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  s record;
  req_beans bigint;
  req_cups bigint;
  req_upgrades integer;
  req_branches integer;
  req_rep numeric;
  base_reward bigint;
  final_reward bigint;
  owned_branches integer;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if tier_num is null or tier_num < 1 or tier_num > 6 then
    raise exception 'Tier tidak valid';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  if coalesce(s.claimed_tiers, '[]'::jsonb) @> to_jsonb(tier_num) then
    raise exception 'Tier sudah diklaim';
  end if;

  if tier_num = 1 then
    req_beans := 500; req_cups := 50; req_upgrades := 0; req_branches := 0; req_rep := 25; base_reward := 150;
  elsif tier_num = 2 then
    req_beans := 2500; req_cups := 250; req_upgrades := 2; req_branches := 0; req_rep := 45; base_reward := 450;
  elsif tier_num = 3 then
    req_beans := 10000; req_cups := 1000; req_upgrades := 4; req_branches := 1; req_rep := 65; base_reward := 1500;
  elsif tier_num = 4 then
    req_beans := 50000; req_cups := 3500; req_upgrades := 4; req_branches := 2; req_rep := 75; base_reward := 5000;
  elsif tier_num = 5 then
    req_beans := 350000; req_cups := 25000; req_upgrades := 4; req_branches := 4; req_rep := 85; base_reward := 20000;
  else
    req_beans := 2500000; req_cups := 80000; req_upgrades := 4; req_branches := 6; req_rep := 90; base_reward := 75000;
  end if;

  req_beans := round(req_beans * (1 + coalesce(s.prestige_level, 0) * 0.35))::bigint;
  if tier_num = 6 then
    req_cups := req_cups * (1 + coalesce(s.prestige_level, 0));
  end if;

  select count(*) into owned_branches
  from jsonb_each_text(coalesce(s.branches, '{}'::jsonb))
  where coalesce(value::integer, 0) > 0;

  if s.bcoin_balance < req_beans
     or s.total_cups_sold < req_cups
     or jsonb_array_length(coalesce(s.upgrades, '[]'::jsonb)) < req_upgrades
     or owned_branches < req_branches
     or s.reputation < req_rep then
    raise exception 'Syarat Tier % belum terpenuhi', tier_num;
  end if;

  final_reward := round(base_reward * (1 + coalesce(s.prestige_level, 0) * 0.5))::bigint;

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    bcoin_balance = s.bcoin_balance + final_reward,
    total_profit = s.total_profit + final_reward,
    claimed_tiers = coalesce(s.claimed_tiers, '[]'::jsonb) || to_jsonb(tier_num),
    updated_at = now()
  where user_id = uid
  returning * into s;

  perform set_config('eskopi.trusted_rpc', '0', true);

  return jsonb_build_object(
    'bcoin_balance', s.bcoin_balance,
    'total_profit', s.total_profit,
    'claimed_tiers', s.claimed_tiers,
    'reward', final_reward
  );
end;
$$;

-- RPC Server Resmi: Prestige / Reborn setelah Tier 6 selesai
drop function if exists eskopi.perform_prestige();
create or replace function eskopi.perform_prestige()
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  s record;
  rem_pro integer;
  rem_rush integer;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  if not (coalesce(s.claimed_tiers, '[]'::jsonb) @> '[6]'::jsonb) then
    raise exception 'Tier 6 harus diselesaikan sebelum Prestige';
  end if;

  if s.total_cups_sold < (coalesce(s.prestige_level, 0) + 1)::bigint * 80000 then
    raise exception 'Syarat penjualan untuk Prestige belum terpenuhi';
  end if;

  rem_pro := case when coalesce(s.pro_barista_until_day, 0) >= coalesce(s.day, 1)
    then s.pro_barista_until_day - s.day else -1 end;
  rem_rush := case when coalesce(s.rush_multiplier, 1) = 4 and coalesce(s.rush_until_day, 0) >= coalesce(s.day, 1)
    then s.rush_until_day - s.day else -1 end;

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    day = 1,
    bcoin_balance = 150,
    reputation = 20,
    popularity = 15,
    location_id = 'residential',
    unlocked_locations = '["residential"]'::jsonb,
    active_menu_id = 'kopi-klasik',
    price_per_cup = 9,
    upgrades = '[]'::jsonb,
    upgrade_levels = '{}'::jsonb,
    branches = '{}'::jsonb,
    claimed_tiers = '[]'::jsonb,
    prestige_level = coalesce(s.prestige_level, 0) + 1,
    pro_barista_until_day = case when rem_pro >= 0 then 1 + rem_pro else 0 end,
    rush_until_day = case when rem_rush >= 0 then 1 + rem_rush else 0 end,
    rush_multiplier = case when rem_rush >= 0 then 4 else 1 end,
    rush_cooldown_until_day = 0,
    last_active_at = now(),
    updated_at = now()
  where user_id = uid
  returning * into s;

  perform set_config('eskopi.trusted_rpc', '0', true);

  return jsonb_build_object(
    'prestige_level', s.prestige_level,
    'day', s.day,
    'bcoin_balance', s.bcoin_balance,
    'pro_barista_until_day', s.pro_barista_until_day,
    'rush_until_day', s.rush_until_day,
    'rush_multiplier', s.rush_multiplier
  );
end;
$$;

revoke all on function eskopi.claim_tier(integer) from public;
revoke all on function eskopi.perform_prestige() from public;

grant execute on function eskopi.claim_tier(integer) to authenticated;
grant execute on function eskopi.perform_prestige() to authenticated;

-- RPC Server Resmi: Beli / Naik Level Upgrade Kedai
drop function if exists eskopi.buy_upgrade(text);
create or replace function eskopi.buy_upgrade(upgrade_id text)
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  s record;
  base_cost integer;
  curr_lvl integer;
  next_lvl integer;
  cost bigint;
  next_upgrades jsonb;
  next_levels jsonb;
  ds jsonb;
  today_text text := to_char((now() at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD');
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  base_cost := case upgrade_id
    when 'espresso' then 120
    when 'promo' then 150
    when 'cooler' then 180
    when 'canopy' then 260
    else null
  end;
  if base_cost is null then
    raise exception 'Upgrade tidak dikenal';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  curr_lvl := coalesce((s.upgrade_levels ->> upgrade_id)::integer,
    case when coalesce(s.upgrades, '[]'::jsonb) @> to_jsonb(upgrade_id) then 1 else 0 end);
  if curr_lvl >= 10 then
    raise exception 'Upgrade sudah level maksimal';
  end if;

  cost := round(base_cost * power(1.9, curr_lvl))::bigint;
  if s.bcoin_balance < cost then
    raise exception 'BCoin tidak cukup (butuh %)', cost;
  end if;

  next_lvl := curr_lvl + 1;
  next_levels := jsonb_set(coalesce(s.upgrade_levels, '{}'::jsonb), array[upgrade_id], to_jsonb(next_lvl));
  select coalesce(jsonb_agg(key), '[]'::jsonb) into next_upgrades
  from jsonb_each_text(next_levels)
  where coalesce(value::integer, 0) > 0;

  ds := coalesce(s.daily_state, '{}'::jsonb);
  if (ds ->> 'date') is distinct from today_text then
    ds := jsonb_build_object('date', today_text, 'cups', 0, 'taps', 0, 'upgrades', 1, 'claimedIds', '[]'::jsonb, 'bonusClaimed', false);
  else
    ds := jsonb_set(ds, '{upgrades}', to_jsonb(coalesce((ds ->> 'upgrades')::integer, 0) + 1));
  end if;

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    bcoin_balance = s.bcoin_balance - cost,
    upgrades = next_upgrades,
    upgrade_levels = next_levels,
    daily_state = ds,
    updated_at = now()
  where user_id = uid
  returning * into s;

  perform set_config('eskopi.trusted_rpc', '0', true);

  return jsonb_build_object(
    'bcoin_balance', s.bcoin_balance,
    'upgrades', s.upgrades,
    'upgrade_levels', s.upgrade_levels,
    'daily_state', s.daily_state,
    'next_level', next_lvl
  );
end;
$$;

-- RPC Server Resmi: Buka / Naik Level Cabang Franchise
drop function if exists eskopi.buy_branch(text);
create or replace function eskopi.buy_branch(branch_id text)
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  s record;
  base_cost integer;
  curr_lvl integer;
  next_lvl integer;
  cost bigint;
  next_branches jsonb;
  ds jsonb;
  today_text text := to_char((now() at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD');
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  base_cost := case branch_id
    when 'residential' then 1500
    when 'park' then 5000
    when 'office' then 18000
    when 'mall' then 60000
    when 'smallstore' then 200000
    when 'bigstore' then 650000
    else null
  end;
  if base_cost is null then
    raise exception 'Cabang tidak dikenal';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  if not (coalesce(s.unlocked_locations, '["residential"]'::jsonb) ? branch_id) then
    raise exception 'Lokasi cabang belum terbuka';
  end if;

  curr_lvl := coalesce((s.branches ->> branch_id)::integer, 0);
  if curr_lvl >= 10 then
    raise exception 'Cabang sudah level maksimal';
  end if;

  cost := round(base_cost * power(1.6, curr_lvl))::bigint;
  if s.bcoin_balance < cost then
    raise exception 'BCoin tidak cukup (butuh %)', cost;
  end if;

  next_lvl := curr_lvl + 1;
  next_branches := jsonb_set(coalesce(s.branches, '{}'::jsonb), array[branch_id], to_jsonb(next_lvl));

  ds := coalesce(s.daily_state, '{}'::jsonb);
  if (ds ->> 'date') is distinct from today_text then
    ds := jsonb_build_object('date', today_text, 'cups', 0, 'taps', 0, 'upgrades', 1, 'claimedIds', '[]'::jsonb, 'bonusClaimed', false);
  else
    ds := jsonb_set(ds, '{upgrades}', to_jsonb(coalesce((ds ->> 'upgrades')::integer, 0) + 1));
  end if;

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    bcoin_balance = s.bcoin_balance - cost,
    branches = next_branches,
    daily_state = ds,
    updated_at = now()
  where user_id = uid
  returning * into s;

  perform set_config('eskopi.trusted_rpc', '0', true);

  return jsonb_build_object(
    'bcoin_balance', s.bcoin_balance,
    'branches', s.branches,
    'daily_state', s.daily_state,
    'next_level', next_lvl
  );
end;
$$;

-- RPC Server Resmi: Buka Lokasi Kedai Baru
drop function if exists eskopi.unlock_location(text);
create or replace function eskopi.unlock_location(loc_id text)
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  s record;
  unlock_cost bigint;
  rent_cost bigint;
  req_rep numeric;
  req_cups bigint;
  total_upfront bigint;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if loc_id = 'park' then
    unlock_cost := 600; rent_cost := 40; req_rep := 35; req_cups := 250;
  elsif loc_id = 'office' then
    unlock_cost := 3500; rent_cost := 110; req_rep := 50; req_cups := 1500;
  elsif loc_id = 'mall' then
    unlock_cost := 15000; rent_cost := 260; req_rep := 65; req_cups := 6000;
  elsif loc_id = 'smallstore' then
    unlock_cost := 60000; rent_cost := 600; req_rep := 78; req_cups := 20000;
  elsif loc_id = 'bigstore' then
    unlock_cost := 220000; rent_cost := 1400; req_rep := 88; req_cups := 50000;
  else
    raise exception 'Lokasi tidak valid untuk dibuka';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  if coalesce(s.unlocked_locations, '["residential"]'::jsonb) ? loc_id then
    raise exception 'Lokasi sudah terbuka';
  end if;

  if s.reputation < req_rep then
    raise exception 'Reputasi minimal % persen untuk membuka lokasi ini', req_rep;
  end if;
  if s.total_cups_sold < req_cups then
    raise exception 'Penjualan minimal % gelas untuk membuka lokasi ini', req_cups;
  end if;

  total_upfront := unlock_cost + rent_cost;
  if s.bcoin_balance < total_upfront then
    raise exception 'BCoin tidak cukup (butuh %)', total_upfront;
  end if;

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    bcoin_balance = s.bcoin_balance - total_upfront,
    location_id = loc_id,
    unlocked_locations = coalesce(s.unlocked_locations, '["residential"]'::jsonb) || to_jsonb(loc_id),
    updated_at = now()
  where user_id = uid
  returning * into s;

  perform set_config('eskopi.trusted_rpc', '0', true);

  return jsonb_build_object(
    'bcoin_balance', s.bcoin_balance,
    'location_id', s.location_id,
    'unlocked_locations', s.unlocked_locations
  );
end;
$$;

-- RPC Server Resmi: Klaim Misi Harian (cups / taps / upgrades)
drop function if exists eskopi.claim_daily_quest(text);
create or replace function eskopi.claim_daily_quest(quest_id text)
returns jsonb
language plpgsql
security definer set search_path = eskopi, public
as $$
declare
  uid uuid := auth.uid();
  s record;
  ds jsonb;
  today_text text := to_char((now() at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD');
  target_val integer;
  base_bcoin integer;
  loc_lvl integer;
  bcoin_gain bigint;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if quest_id = 'cups' then
    target_val := 100; base_bcoin := 350;
  elsif quest_id = 'taps' then
    target_val := 40; base_bcoin := 250;
  elsif quest_id = 'upgrades' then
    target_val := 2; base_bcoin := 500;
  else
    raise exception 'Misi harian tidak dikenal';
  end if;

  select * into s from eskopi.saves where user_id = uid for update;
  if not found then
    raise exception 'Save data tidak ditemukan';
  end if;

  ds := coalesce(s.daily_state, '{}'::jsonb);
  if coalesce(ds ->> 'date', '') <> today_text then
    raise exception 'Progres misi harian hari ini belum tercatat';
  end if;
  if coalesce(ds -> 'claimedIds', '[]'::jsonb) @> to_jsonb(quest_id) then
    raise exception 'Misi harian sudah diklaim';
  end if;
  if coalesce((ds ->> quest_id)::integer, 0) < target_val then
    raise exception 'Target misi harian belum tercapai';
  end if;

  loc_lvl := case coalesce(s.location_id, 'residential')
    when 'bigstore' then 6
    when 'smallstore' then 5
    when 'mall' then 4
    when 'office' then 3
    when 'park' then 2
    else 1
  end;
  bcoin_gain := round(base_bcoin * loc_lvl * (1 + coalesce(s.prestige_level, 0) * 0.5))::bigint;
  ds := jsonb_set(ds, '{claimedIds}', coalesce(ds -> 'claimedIds', '[]'::jsonb) || to_jsonb(quest_id));

  perform set_config('eskopi.trusted_rpc', '1', true);

  update eskopi.saves
  set
    bcoin_balance = s.bcoin_balance + bcoin_gain,
    total_profit = s.total_profit + bcoin_gain,
    daily_state = ds,
    updated_at = now()
  where user_id = uid
  returning * into s;

  perform set_config('eskopi.trusted_rpc', '0', true);

  return jsonb_build_object(
    'bcoin_balance', s.bcoin_balance,
    'total_profit', s.total_profit,
    'daily_state', s.daily_state,
    'bcoin_gain', bcoin_gain
  );
end;
$$;

revoke all on function eskopi.buy_upgrade(text) from public;
revoke all on function eskopi.buy_branch(text) from public;
revoke all on function eskopi.unlock_location(text) from public;
revoke all on function eskopi.claim_daily_quest(text) from public;

grant execute on function eskopi.buy_upgrade(text) to authenticated;
grant execute on function eskopi.buy_branch(text) to authenticated;
grant execute on function eskopi.unlock_location(text) to authenticated;
grant execute on function eskopi.claim_daily_quest(text) to authenticated;

-- Migrasi kolom saldo & penjualan ke bigint (mencegah int4 overflow pada progresi 12 bulan)
drop function if exists eskopi.get_leaderboard();
alter table eskopi.saves
  alter column bcoin_balance type bigint,
  alter column total_cups_sold type bigint,
  alter column total_profit type bigint;

-- Leaderboard Es Kopi (diurutkan dari BCoin terbanyak & gelas terjual)
create or replace function eskopi.get_leaderboard()
returns table (
  username text,
  bcoin_balance bigint,
  day integer,
  total_cups_sold bigint,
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
