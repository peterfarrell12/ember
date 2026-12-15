-- The website's waitlist says where each person came from, and whether they asked for the 30-Client Playbook; and
-- the site keeps counts of its own (visits and Playbook downloads, by day and by link). No pixel, no cookie.
--
-- A source is two things, named as a lead's are in Sales (coach_leads.src, src_tag) and as a coach's tracked link
-- will be: `src`, a word from one fixed list, and `src_tag`, a short label Ember gave the link ("bio",
-- "reel-protein"). A link to the site carries them as ?s=ig&t=bio. A word outside the list is kept as 'other' and
-- never as typed, and a label is cut to small letters, digits and hyphens, so nothing a stranger writes into an
-- address is stored as they wrote it.
--
-- The counts hold no person: a day, a kind, a source and a number. Nothing about a visitor or their device is
-- kept, so the same person twice is two visits. Nobody reads either table through the API; the owner reads the
-- `pilot` views in the dashboard, beside the pilot's other figures.

-- ---------- the names ----------
-- The one list: the keys of Sales's SL_SRC (web/src/app/sales.js), which a coach's tracked links use too, less the
-- ones only a coach's own pages set (page, book, form). Keep them in step.
create function public.site_src(p text) returns text
  language sql immutable set search_path = ''
as $$
  select case
    when p is null or btrim(p) = '' then ''
    when lower(btrim(p)) in ('ig', 'tt', 'fb', 'yt', 'li', 'wa', 'email', 'ref', 'partner', 'client', 'friend', 'gym',
      'search', 'event', 'ad', 'qr', 'story', 'post', 'bio', 'social', 'other') then lower(btrim(p))
    else 'other'
  end;
$$;

-- A label: small letters, digits and hyphens, 40 at most.
create function public.site_tag(p text) returns text
  language sql immutable set search_path = ''
as $$
  select left(btrim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '-', 'g'), '-+', '-', 'g'), '-'), 40);
$$;

revoke all on function public.site_src(text) from public, anon, authenticated;
revoke all on function public.site_tag(text) from public, anon, authenticated;

-- ---------- the waitlist ----------
alter table public.waitlist
  add column src      text not null default '' check (src = public.site_src(src)),
  add column src_tag  text not null default '' check (src_tag = public.site_tag(src_tag)),
  add column playbook boolean not null default false;  -- they asked for the Playbook

-- The same function with three more things it may be told. A page loaded before this change still calls it with
-- the first six and is answered as before.
drop function public.waitlist_join(text, text, boolean, text, text, text);
create function public.waitlist_join(
  p_email text, p_kind text, p_consent boolean,
  p_name text default '', p_clients text default '', p_app text default '',
  p_src text default '', p_tag text default '', p_playbook boolean default false
) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  s text := public.site_src(p_src);
begin
  if p_consent is not true then
    raise exception 'consent needed' using errcode = '22023';
  end if;
  if (select count(*) from public.waitlist where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'busy, try again later' using errcode = '53400';
  end if;
  -- Someone already on the list who comes back for the Playbook is marked as having asked for it. Where they first
  -- came from is never overwritten, and the answer is the same either way.
  insert into public.waitlist (email, name, kind, clients, current_app, consent, src, src_tag, playbook)
  values (trim(p_email), trim(coalesce(p_name, '')), p_kind, coalesce(p_clients, ''), trim(coalesce(p_app, '')), true,
          s, case when s = '' then '' else public.site_tag(p_tag) end, coalesce(p_playbook, false))
  on conflict ((lower(email))) do update set playbook = public.waitlist.playbook or excluded.playbook;
end;
$$;

revoke all on function public.waitlist_join(text, text, boolean, text, text, text, text, text, boolean) from public;
grant execute on function public.waitlist_join(text, text, boolean, text, text, text, text, text, boolean) to anon, authenticated;

-- ---------- the site's own counts ----------
create table public.site_counts (
  day      date not null,
  kind     text not null check (kind in ('visit', 'download')),
  src      text not null default '' check (src = public.site_src(src)),
  src_tag  text not null default '' check (src_tag = public.site_tag(src_tag)),
  n        integer not null default 0 check (n >= 0),
  primary key (day, kind, src, src_tag)
);
alter table public.site_counts enable row level security;
revoke all on public.site_counts from anon, authenticated;

-- How many were counted in each hour, only so a script cannot run the numbers up without end. Old hours are
-- dropped as new ones are written.
create table public.site_count_hours (
  hour timestamptz primary key,
  n    integer not null default 0
);
alter table public.site_count_hours enable row level security;
revoke all on public.site_count_hours from anon, authenticated;

-- One more visit, or one more download, for today (Ireland's day). Anyone can call it and it says nothing back.
-- At most 3,000 an hour in all, and 300 different rows a day: past that a label is dropped and the count goes to
-- its source alone, so made-up labels cannot fill the table.
create function public.site_count(p_kind text, p_src text default '', p_tag text default '') returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  h timestamptz := date_trunc('hour', now());
  s text := public.site_src(p_src);
  t text := case when public.site_src(p_src) = '' then '' else public.site_tag(p_tag) end;
  seen integer;
begin
  if p_kind is null or p_kind not in ('visit', 'download') then
    raise exception 'bad kind' using errcode = '22023';
  end if;
  insert into public.site_count_hours as c (hour, n) values (h, 1)
    on conflict (hour) do update set n = c.n + 1
    returning c.n into seen;
  if seen > 3000 then return; end if;
  if seen = 1 then delete from public.site_count_hours where hour < h - interval '2 days'; end if;
  if t <> ''
     and not exists (select 1 from public.site_counts where day = d and kind = p_kind and src = s and src_tag = t)
     and (select count(*) from public.site_counts where day = d) >= 300 then
    t := '';
  end if;
  insert into public.site_counts as c (day, kind, src, src_tag, n) values (d, p_kind, s, t, 1)
    on conflict (day, kind, src, src_tag) do update set n = c.n + 1;
end;
$$;

revoke all on function public.site_count(text, text, text) from public;
grant execute on function public.site_count(text, text, text) to anon, authenticated;

-- ---------- for the owner ----------
-- In the dashboard's SQL editor: select * from pilot.waitlist_sources;
-- A source of '' is a link with no tag.

-- Each link, from visit to sign-up: everything so far.
create view pilot.waitlist_sources as
with w as (
  select src, src_tag, count(*) as signups,
    count(*) filter (where kind = 'coach') as coaches,
    count(*) filter (where kind = 'self') as for_themselves,
    count(*) filter (where playbook) as asked_for_playbook,
    min(created_at)::date as first_signup, max(created_at)::date as latest_signup
  from public.waitlist group by 1, 2
), c as (
  select src, src_tag,
    coalesce(sum(n) filter (where kind = 'visit'), 0) as visits,
    coalesce(sum(n) filter (where kind = 'download'), 0) as playbook_downloads
  from public.site_counts group by 1, 2
)
select coalesce(w.src, c.src) as src, coalesce(w.src_tag, c.src_tag) as src_tag,
  coalesce(c.visits, 0) as visits, coalesce(w.signups, 0) as signups, coalesce(w.coaches, 0) as coaches,
  coalesce(w.for_themselves, 0) as for_themselves, coalesce(w.asked_for_playbook, 0) as asked_for_playbook,
  coalesce(c.playbook_downloads, 0) as playbook_downloads, w.first_signup, w.latest_signup
from w full join c on w.src = c.src and w.src_tag = c.src_tag
order by 4 desc, 3 desc, 1, 2;

-- Sign-ups each week (Monday start) by source.
create view pilot.waitlist_weekly as
select date_trunc('week', created_at at time zone 'Europe/Dublin')::date as week, src,
  count(*) as signups,
  count(*) filter (where kind = 'coach') as coaches,
  count(*) filter (where playbook) as asked_for_playbook
from public.waitlist
group by 1, 2
order by 1 desc, 3 desc, 2;

-- Visits and Playbook downloads, a row a day and a link. Visits are times the page was opened, not people.
create view pilot.site_daily as
select day, src, src_tag,
  coalesce(sum(n) filter (where kind = 'visit'), 0) as visits,
  coalesce(sum(n) filter (where kind = 'download'), 0) as playbook_downloads
from public.site_counts
group by 1, 2, 3
order by 1 desc, 4 desc, 2, 3;

revoke all on all tables in schema pilot from public, anon, authenticated;
