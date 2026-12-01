-- WHOOP: what the server keeps so that it can fetch a person's WHOOP days for them.
--
-- Only the connection is stored: the tokens WHOOP issued for this person. No WHOOP data is kept here; what
-- is fetched goes straight back to the person's own app. Nobody can read these tables through the API, not
-- even the person themselves: there are no policies, and only the `whoop` server function (with the service
-- role) touches them. The tokens are removed when the person disconnects or deletes their account.

create table public.whoop_links (
  user_id       uuid primary key references auth.users on delete cascade,
  access_token  text not null,
  refresh_token text not null,
  expires_at    timestamptz not null,
  connected_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- A one-use, eight-character state for a sign-in to WHOOP that is under way. WHOOP requires exactly eight
-- characters, so it cannot carry who is connecting: that is looked up here, once, within ten minutes.
create table public.whoop_states (
  state      text primary key check (char_length(state) = 8),
  user_id    uuid not null references auth.users on delete cascade,
  back       text not null check (char_length(back) <= 200),
  created_at timestamptz not null default now()
);

alter table public.whoop_links enable row level security;
alter table public.whoop_states enable row level security;
revoke all on public.whoop_links from anon, authenticated;
revoke all on public.whoop_states from anon, authenticated;
