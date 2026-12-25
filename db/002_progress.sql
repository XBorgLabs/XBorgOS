-- What each signed in person has done on the desktop: best Chomp Run score,
-- streak days, quests, calls and unlocked looks. Already applied to the
-- "xborg-os" project. One row per FanBase user. No emails, wallets or balances.

create table public.progress (
  user_id text primary key check (length(user_id) between 1 and 128),
  chomp_best integer not null default 0 check (chomp_best between 0 and 99999),
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object' and pg_column_size(state) < 200000),
  started_on date not null default current_date,
  updated_at timestamptz not null default now()
);

grant select on public.progress to xborg_site;
grant insert (user_id, chomp_best, state) on public.progress to xborg_site;
grant update (chomp_best, state, updated_at) on public.progress to xborg_site;
