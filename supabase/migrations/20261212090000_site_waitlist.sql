-- The waitlist on the Ember Train website (site/): a coach asking to join the pilot, or someone asking to hear
-- when the phone apps are out. Kept in this project's own database in the EU, never sent to an outside mailing
-- or form service.
--
-- The page is not signed in, so it writes through one function, waitlist_join, which anyone can call. Nobody can
-- read the table through the API, not even the person who joined: the owner reads it in the dashboard. Joining
-- twice with the same email changes nothing and says the same thing, so the form cannot be used to find out
-- whether an address is on the list. At most 300 joins an hour in all, so a script cannot fill the table.
-- To be taken off, a person asks the owner, who deletes the row (and the privacy notice says so).

create table public.waitlist (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  email       text not null check (char_length(email) between 6 and 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name        text not null default '' check (char_length(name) <= 80),
  kind        text not null check (kind in ('coach', 'self')),
  clients     text not null default '' check (clients in ('', '0', '1-5', '6-20', '21-50', '51+')),
  current_app text not null default '' check (char_length(current_app) <= 40),
  consent     boolean not null check (consent)  -- they ticked the box; nothing is kept without it
);
create unique index waitlist_email on public.waitlist (lower(email));
create index waitlist_created on public.waitlist (created_at);

alter table public.waitlist enable row level security;
revoke all on public.waitlist from anon, authenticated;

create function public.waitlist_join(
  p_email text, p_kind text, p_consent boolean,
  p_name text default '', p_clients text default '', p_app text default ''
) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if p_consent is not true then
    raise exception 'consent needed' using errcode = '22023';
  end if;
  if (select count(*) from public.waitlist where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'busy, try again later' using errcode = '53400';
  end if;
  insert into public.waitlist (email, name, kind, clients, current_app, consent)
  values (trim(p_email), trim(coalesce(p_name, '')), p_kind, coalesce(p_clients, ''), trim(coalesce(p_app, '')), true)
  on conflict ((lower(email))) do nothing;
end;
$$;

revoke all on function public.waitlist_join(text, text, boolean, text, text, text) from public;
grant execute on function public.waitlist_join(text, text, boolean, text, text, text) to anon, authenticated;
