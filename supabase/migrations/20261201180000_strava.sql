-- Strava: what the server keeps so that it can fetch a person's recent Strava activities for them.
--
-- Only the connection is stored: the tokens Strava issued for this person, and their Strava athlete number
-- (Strava names the athlete, not the Ember account, when it tells Ember that access was withdrawn). No
-- Strava activity is kept here; what is fetched goes straight back to the person's own app. Nobody can read
-- these tables through the API, not even the person themselves: there are no policies, and only the
-- `strava` server function (with the service role) touches them. The tokens are removed when the person
-- disconnects, when Strava says they have withdrawn access, or when they delete their account.

create table public.strava_links (
  user_id       uuid primary key references auth.users on delete cascade,
  athlete_id    bigint not null,
  access_token  text not null,
  refresh_token text not null,
  expires_at    timestamptz not null,
  connected_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index strava_links_athlete on public.strava_links (athlete_id);

-- A one-use state for a sign-in to Strava that is under way: it says who is connecting and where their
-- browser goes afterwards, and is read once, within ten minutes.
create table public.strava_states (
  state      text primary key check (char_length(state) between 16 and 64),
  user_id    uuid not null references auth.users on delete cascade,
  back       text not null check (char_length(back) <= 200),
  created_at timestamptz not null default now()
);

alter table public.strava_links enable row level security;
alter table public.strava_states enable row level security;
revoke all on public.strava_links from anon, authenticated;
revoke all on public.strava_states from anon, authenticated;
