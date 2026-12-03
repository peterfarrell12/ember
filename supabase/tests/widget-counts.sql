-- The key a coach's iPhone widgets use: what it opens, and what it does not.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/widget-counts.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0ac', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000c0ad', 'other-coach@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e01', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e02', 'niamh@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e03', 'cian@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0ac', '00000000-0000-0000-0000-0000000c1e01', 'W1', 'active', 'Coach', 'Aoife'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000c0ac', '00000000-0000-0000-0000-0000000c1e02', 'W2', 'active', 'Coach', 'Niamh'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000c0ad', '00000000-0000-0000-0000-0000000c1e03', 'W3', 'active', 'Other', 'Cian');

-- Aoife: one check-in waiting, one already answered, one self check-in (never waits), three messages of
-- which the coach has read the first. Niamh: nothing. Cian belongs to the other coach.
insert into public.coach_checkins (link_id, week, kind, feedback) values
  ('10000000-0000-0000-0000-000000000001', '2026-11-30', 'checkin', null),
  ('10000000-0000-0000-0000-000000000001', '2026-11-23', 'checkin', 'Good week.'),
  ('10000000-0000-0000-0000-000000000001', '2026-11-30', 'self', null),
  ('10000000-0000-0000-0000-000000000003', '2026-11-30', 'checkin', null);
insert into public.coach_messages (link_id, sender, body, created_at) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c1e01', 'one', now() - interval '3 hours'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c1e01', 'two', now() - interval '1 hour'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c1e01', 'three', now() - interval '5 minutes'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0ac', 'from the coach', now() - interval '1 minute'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000c1e03', 'to the other coach', now());
insert into public.coach_reads (link_id, user_id, read_at) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0ac', now() - interval '2 hours');
insert into public.coach_slots (coach_id, starts_at, link_id, booked_at) values
  ('00000000-0000-0000-0000-00000000c0ac', now() + interval '3 hours', '10000000-0000-0000-0000-000000000002', now()),
  ('00000000-0000-0000-0000-00000000c0ac', now() + interval '5 hours', null, null),
  ('00000000-0000-0000-0000-00000000c0ac', now() + interval '3 days', '10000000-0000-0000-0000-000000000001', now());

do $$
declare k text; k2 text; other text; r jsonb;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000c0ac');
  k := public.widget_key_make();
  if char_length(k) <> 64 then raise exception 'the key should be 64 characters, got %', char_length(k); end if;
  if exists (select 1 from public.widget_keys w where w.hash = k) then raise exception 'the key itself must not be stored'; end if;

  r := public.widget_counts(k);
  if (r->>'ck')::int <> 1 then raise exception 'check-ins waiting: wanted 1, got %', r->>'ck'; end if;
  if (r->>'msg')::int <> 1 then raise exception 'clients with unread: wanted 1, got %', r->>'msg'; end if;
  if (r->>'unread')::int <> 2 then raise exception 'unread messages: wanted 2, got %', r->>'unread'; end if;
  if (r->>'calls')::int <> 1 then raise exception 'calls in the next day: wanted 1, got %', r->>'calls'; end if;
  -- counts and a time, and nothing else
  if (select array_agg(x order by x) from jsonb_object_keys(r) x) <> array['at', 'calls', 'ck', 'msg', 'unread'] then
    raise exception 'the reply carries more than counts: %', r;
  end if;

  -- a key nobody has, a short one and none at all say nothing
  if public.widget_counts(repeat('0', 64)) is not null then raise exception 'an unknown key was answered'; end if;
  if public.widget_counts('abc') is not null then raise exception 'a short key was answered'; end if;
  if public.widget_counts(null) is not null then raise exception 'no key was answered'; end if;

  -- another coach's key opens only their own desk
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000c0ad');
  other := public.widget_key_make();
  r := public.widget_counts(other);
  if (r->>'ck')::int <> 1 or (r->>'unread')::int <> 1 or (r->>'calls')::int <> 0 then
    raise exception 'the other coach: wanted 1 check-in, 1 unread, 0 calls, got %', r;
  end if;

  -- a new key replaces the old one
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000c0ac');
  k2 := public.widget_key_make();
  if public.widget_counts(k) is not null then raise exception 'the replaced key still works'; end if;
  if public.widget_counts(k2) is null then raise exception 'the new key does not work'; end if;

  -- signing out drops it, and only the caller's own
  perform public.widget_key_drop();
  if public.widget_counts(k2) is not null then raise exception 'a dropped key still works'; end if;
  if public.widget_counts(other) is null then raise exception 'dropping one key dropped another person''s'; end if;

  -- nobody reads the table through the API
  if has_table_privilege('authenticated', 'public.widget_keys', 'select') or has_table_privilege('anon', 'public.widget_keys', 'select') then
    raise exception 'widget_keys can be read through the API';
  end if;
  if has_function_privilege('anon', 'public.widget_key_make()', 'execute') then
    raise exception 'someone not signed in can make a key';
  end if;
  raise notice 'all checks passed';
end;
$$;
rollback;
