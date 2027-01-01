-- The holder cards database (Neon project "xborg-os", database "xborg_os").
-- Already applied there. Run it as the owner to set up a new one, then give
-- xborg_site a password and put its connection string in CARDS_DATABASE_URL.
--
-- One card per FanBase user. No emails, wallets or balances.

create table public.cards (
  user_id text primary key check (length(user_id) between 1 and 128),
  member_no integer generated always as identity unique,
  handle text not null check (length(handle) between 1 and 32),
  finish text not null check (finish in ('graphite','steel','violet','funded','gold','season20','signal','obsidian')),
  background text not null check (background in ('mist','chrome','warp','neural','swirl','eclipse','plume','aurora','rays','horizon')),
  effect text not null default 'still' check (effect in ('still','glitch','hologram','crt')),
  made_on date not null default current_date,
  updated_at timestamptz not null default now()
);

-- The site's own login: read and save cards, nothing else. It cannot delete,
-- change the table, or touch a member number or the date a card was made.
revoke all on schema public from public;
revoke all on database xborg_os from public;
create role xborg_site login; -- set its password separately
grant connect on database xborg_os to xborg_site;
grant usage on schema public to xborg_site;
grant select on public.cards to xborg_site;
grant insert (user_id, handle, finish, background, effect) on public.cards to xborg_site;
grant update (handle, finish, background, effect, updated_at) on public.cards to xborg_site;
