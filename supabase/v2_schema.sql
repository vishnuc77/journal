-- Journal v2.0 Schema & Seed Data
-- Run this in Supabase Dashboard -> SQL Editor -> New query.
-- Existing v1 tables (trades, alt_trades) and Storage (trade-screenshots) are untouched.

-- Helper trigger for updated_at timestamps
create or replace function public.v2_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Dynamic dropdown options (Setup, Location, Trigger, Reason for Exit)
create table if not exists public.v2_manage_options (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('setup', 'location', 'trigger', 'exit_reason')),
  label text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists v2_manage_options_cat_label_uidx
  on public.v2_manage_options (category, lower(label));

-- 2. Daily Context (one row per UTC calendar day)
create table if not exists public.v2_daily_contexts (
  id uuid primary key default gen_random_uuid(),
  trade_day date not null unique,
  economic_events text,
  how_are_you text check (how_are_you is null or how_are_you in ('A', 'B', 'C', 'D')),
  asia_context text,
  london_context text,
  ny_context text,
  was_context_accurate text,
  screenshots jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists v2_daily_contexts_updated_at on public.v2_daily_contexts;
create trigger v2_daily_contexts_updated_at
  before update on public.v2_daily_contexts
  for each row execute function public.v2_set_updated_at();

-- 3. BTC LTF Trades (v2)
create table if not exists public.v2_trades (
  id uuid primary key default gen_random_uuid(),
  trade_day date not null,
  entry_time timestamptz not null,
  exit_time timestamptz,
  session text check (session is null or session in ('Asia', 'London', 'Pre-NYO', 'NY')),
  direction text not null check (direction in ('Long', 'Short')),
  setup text,
  grade text check (grade is null or grade in ('S', 'A', 'B', 'C')),
  entry_price numeric,
  exit_price numeric,
  size_usd numeric,
  size_btc numeric,
  pnl numeric,
  stop_loss numeric,
  target_price numeric,
  fees numeric default 0,
  mae_price numeric,
  mfe_price numeric,
  locations text[] not null default '{}',
  triggers text[] not null default '{}',
  thoughts_on_entry text,
  management text,
  reason_for_exit text,
  roundtripped boolean not null default false,
  would_repeat text check (would_repeat is null or would_repeat in ('Yes', 'No', 'Unsure')),
  comments text,
  screenshots jsonb not null default '{"entry":[],"during":[],"after":[]}'::jsonb,
  import_source text not null default 'manual' check (import_source in ('manual', 'lighter', 'txflow')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists v2_trades_trade_day_idx on public.v2_trades (trade_day desc);
create index if not exists v2_trades_entry_time_idx on public.v2_trades (entry_time desc);

drop trigger if exists v2_trades_updated_at on public.v2_trades;
create trigger v2_trades_updated_at
  before update on public.v2_trades
  for each row execute function public.v2_set_updated_at();

-- 4. To-do list (persistent, drag-ordered)
create table if not exists public.v2_todos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  completed boolean not null default false,
  sort_order integer not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 5. Key/value settings (e.g., analytics_min_sample_size)
create table if not exists public.v2_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

drop trigger if exists v2_settings_updated_at on public.v2_settings;
create trigger v2_settings_updated_at
  before update on public.v2_settings
  for each row execute function public.v2_set_updated_at();

-- Enable RLS (single-user authenticated access only)
alter table public.v2_manage_options enable row level security;
alter table public.v2_daily_contexts enable row level security;
alter table public.v2_trades enable row level security;
alter table public.v2_todos enable row level security;
alter table public.v2_settings enable row level security;

drop policy if exists "v2_auth_manage_options" on public.v2_manage_options;
create policy "v2_auth_manage_options" on public.v2_manage_options
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

drop policy if exists "v2_auth_daily_contexts" on public.v2_daily_contexts;
create policy "v2_auth_daily_contexts" on public.v2_daily_contexts
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

drop policy if exists "v2_auth_trades" on public.v2_trades;
create policy "v2_auth_trades" on public.v2_trades
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

drop policy if exists "v2_auth_todos" on public.v2_todos;
create policy "v2_auth_todos" on public.v2_todos
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

drop policy if exists "v2_auth_settings" on public.v2_settings;
create policy "v2_auth_settings" on public.v2_settings
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- Seed default Manage options (idempotent)
insert into public.v2_manage_options (category, label, sort_order) values
  -- Setups
  ('setup', 'Reversion', 1),
  ('setup', 'Momentum', 2),
  ('setup', 'Momentum loss', 3),
  -- Locations
  ('location', 'DVWAP', 1),
  ('location', 'DVAH', 2),
  ('location', 'DVAH2', 3),
  ('location', 'DVAL', 4),
  ('location', 'DVAL2', 5),
  ('location', '1dr', 6),
  ('location', 'WVWAP', 7),
  ('location', 'WVAH', 8),
  ('location', 'WVAH2', 9),
  ('location', 'WVAL', 10),
  ('location', 'WVAL2', 11),
  ('location', '7dr', 12),
  ('location', 'MVWAP', 13),
  ('location', 'MVAH', 14),
  ('location', 'MVAH2', 15),
  ('location', 'MVAL', 16),
  ('location', 'MVAL2', 17),
  ('location', '30dr', 18),
  ('location', 'pWVWAP', 19),
  ('location', 'pWVAH', 20),
  ('location', 'pWVAL', 21),
  ('location', 'pMVWAP', 22),
  ('location', 'pMVAH', 23),
  ('location', 'pMVAL', 24),
  ('location', 'QVWAP', 25),
  ('location', 'QVAH', 26),
  ('location', 'QVAH2', 27),
  ('location', 'QVAL', 28),
  ('location', 'QVAL2', 29),
  ('location', 'YVWAP', 30),
  ('location', 'YVAH', 31),
  ('location', 'YVAH2', 32),
  ('location', 'YVAL', 33),
  ('location', 'YVAL2', 34),
  ('location', 'pQVWAP', 35),
  ('location', 'pQVAH', 36),
  ('location', 'pQVAL', 37),
  ('location', 'pYVWAP', 38),
  ('location', 'pYVAH', 39),
  ('location', 'pYVAL', 40),
  -- Triggers
  ('trigger', 'high volume', 1),
  ('trigger', 'my side puking', 2),
  ('trigger', 'opposite side opening', 3),
  ('trigger', 'tick structure', 4),
  -- Reasons for exit
  ('exit_reason', 'Target reached', 1),
  ('exit_reason', 'Early TP - fear', 2),
  ('exit_reason', 'SL hit', 3),
  ('exit_reason', 'Manual invalidation', 4),
  ('exit_reason', 'Held past stop', 5)
on conflict (category, lower(label)) do nothing;

insert into public.v2_settings (key, value)
values ('analytics_min_sample_size', '10'::jsonb)
on conflict (key) do nothing;
