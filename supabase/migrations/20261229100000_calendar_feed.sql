-- A coach's calendar link (plan 8 of the 7 December 2026 walkthrough, round 1; owner's approval the same day).
--
-- A coach adds one private address to Google Calendar, Apple Calendar or Outlook, and their calls, the
-- check-ins due and what they put off ("Later") show there and keep themselves up to date. Nobody signs in to
-- Google: the calendar app fetches the address by itself every so often.
--
-- A calendar app cannot hold the coach's sign-in, so the address carries a key of its own, as the widgets do:
--
--   cal_feeds        one row per person: the SHA-256 of their key, and what their app last said is coming up
--                    (`items`: a client's first name and initial, the kind of thing and its day; never a
--                    figure, a message, an answer or anything about health or a cycle). Nobody reads it
--                    through the API. The key itself is given back once, when it is made.
--   cal_feed_read    what the key opens: those items, and the calls clients have booked from the coach's
--                    open times (read live from coach_slots, so a booking shows without the app being opened).
--
-- A new key replaces the old one at once, so a leaked address is stopped by making another. Turning the link
-- off deletes the row and everything in it.

create table public.cal_feeds (
  user_id    uuid primary key references auth.users on delete cascade,
  hash       text not null unique,
  items      jsonb not null default '[]'::jsonb,
  items_at   timestamptz,
  created_at timestamptz not null default now()
);
alter table public.cal_feeds enable row level security;
revoke all on public.cal_feeds from anon, authenticated;

-- The signed-in coach asks for an address. 244 random bits; only the hash is kept. What was already listed
-- stays, so a new address shows the same calendar.
create function public.cal_feed_make() returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if me is null then raise exception 'not_allowed'; end if;
  insert into public.cal_feeds (user_id, hash)
    values (me, encode(sha256(convert_to(k, 'UTF8')), 'hex'))
    on conflict (user_id) do update set hash = excluded.hash, created_at = now();
  return k;
end;
$$;
revoke all on function public.cal_feed_make() from public, anon;
grant execute on function public.cal_feed_make() to authenticated;

-- Turning it off: the address stops working at once, and what it listed is gone.
create function public.cal_feed_drop() returns void
  language sql security definer set search_path = ''
as $$
  delete from public.cal_feeds f where f.user_id = (select auth.uid());
$$;
revoke all on function public.cal_feed_drop() from public, anon;
grant execute on function public.cal_feed_drop() to authenticated;

-- Whether the signed-in person has an address on, and when their app last listed what is coming up.
create function public.cal_feed_state() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('on', true, 'items_at', f.items_at, 'made', f.created_at)
    from public.cal_feeds f where f.user_id = (select auth.uid());
$$;
revoke all on function public.cal_feed_state() from public, anon;
grant execute on function public.cal_feed_state() to authenticated;

-- The coach's app lists what is coming up. Only while an address is on: with none, nothing is kept. The
-- server function cleans every item again before it is shown (supabase/functions/_shared/calfeed.js).
create function public.cal_feed_put(p_items jsonb) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300
     or octet_length(p_items::text) > 60000 then
    raise exception 'not_allowed';
  end if;
  update public.cal_feeds f set items = p_items, items_at = now() where f.user_id = (select auth.uid());
  get diagnostics n = row_count;
  return n = 1;
end;
$$;
revoke all on function public.cal_feed_put(jsonb) from public, anon;
grant execute on function public.cal_feed_put(jsonb) to authenticated;

-- A name as the calendar shows it: the first name and the initial of the last.
create function public.cal_feed_name(p text) returns text
  language sql immutable set search_path = ''
as $$
  select case
    when coalesce(btrim(p), '') = '' then ''
    when position(' ' in regexp_replace(btrim(p), '\s+', ' ', 'g')) = 0 then left(btrim(p), 16)
    else left(split_part(regexp_replace(btrim(p), '\s+', ' ', 'g'), ' ', 1), 16) || ' '
         || upper(left(regexp_replace(regexp_replace(btrim(p), '\s+', ' ', 'g'), '^.* ', ''), 1)) || '.'
  end;
$$;
revoke all on function public.cal_feed_name(text) from public, anon, authenticated;

-- What a calendar app asks, with the key and no sign-in. A key that is not known gets null, which says
-- nothing about whose it might have been. Booked calls from two weeks ago to three months ahead.
create function public.cal_feed_read(p_key text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  who uuid;
  its jsonb;
  calls jsonb;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return null; end if;
  select f.user_id, f.items into who, its from public.cal_feeds f
    where f.hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  if who is null then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'at', floor(extract(epoch from s.starts_at) * 1000),
           'mins', s.mins,
           'l', s.label,
           'n', public.cal_feed_name(l.client_name)) order by s.starts_at), '[]'::jsonb)
    into calls
    from public.coach_slots s
    join public.coach_links l on l.id = s.link_id
   where s.coach_id = who
     and l.status in ('active', 'paused')
     and s.starts_at > now() - interval '14 days'
     and s.starts_at < now() + interval '92 days';

  return jsonb_build_object('items', coalesce(its, '[]'::jsonb), 'calls', calls);
end;
$$;
revoke all on function public.cal_feed_read(text) from public;
grant execute on function public.cal_feed_read(text) to anon, authenticated;
