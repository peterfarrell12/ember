-- A coach's calendar link: what its key opens, and what it does not.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/calendar-feed.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000ca1a', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000ca1b', 'other-coach@test.invalid'),
  ('00000000-0000-0000-0000-0000000ca101', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000ca102', 'cian@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca1a', '00000000-0000-0000-0000-0000000ca101', 'CF1', 'active', 'Coach', 'Aoife  Ní Bhriain'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000ca1b', '00000000-0000-0000-0000-0000000ca102', 'CF2', 'active', 'Other', 'Cian Walsh');
insert into public.coach_slots (coach_id, starts_at, mins, label, link_id, booked_at) values
  ('00000000-0000-0000-0000-00000000ca1a', now() + interval '2 days', 20, 'Form check', '20000000-0000-0000-0000-000000000001', now()),
  ('00000000-0000-0000-0000-00000000ca1a', now() + interval '3 days', 30, '', null, null),
  ('00000000-0000-0000-0000-00000000ca1a', now() + interval '200 days', 30, '', '20000000-0000-0000-0000-000000000001', now()),
  ('00000000-0000-0000-0000-00000000ca1b', now() + interval '2 days', 30, '', '20000000-0000-0000-0000-000000000002', now());

do $$
declare k text; k2 text; r jsonb; ok boolean;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ca1a');

  -- nothing is kept until there is an address
  if public.cal_feed_put('[{"k":"ck","n":"Aoife","d":"2026-12-09"}]'::jsonb) then
    raise exception 'a list was kept with no address on';
  end if;
  if public.cal_feed_state() is not null then raise exception 'state should be null with no address'; end if;

  k := public.cal_feed_make();
  if k !~ '^[0-9a-f]{64}$' then raise exception 'the key should be 64 hex characters, got %', k; end if;
  if exists (select 1 from public.cal_feeds f where f.hash = k) then raise exception 'the key itself must not be stored'; end if;
  if not (public.cal_feed_state() ->> 'on')::boolean then raise exception 'state should say on'; end if;

  ok := public.cal_feed_put('[{"k":"ck","n":"Aoife N.","d":"2026-12-09"}]'::jsonb);
  if not ok then raise exception 'the list should be kept once an address is on'; end if;

  -- too much, or not a list, is refused
  begin
    perform public.cal_feed_put('{"k":"ck"}'::jsonb);
    raise exception 'an object should be refused';
  exception when raise_exception then
    if sqlerrm <> 'not_allowed' then raise; end if;
  end;
  begin
    perform public.cal_feed_put((select jsonb_agg(jsonb_build_object('k', 'ck', 'n', 'A', 'd', '2026-12-09')) from generate_series(1, 301)));
    raise exception 'more than 300 items should be refused';
  exception when raise_exception then
    if sqlerrm <> 'not_allowed' then raise; end if;
  end;

  -- what the key opens: the list, and the coach's own booked calls inside three months, by first name and initial
  r := public.cal_feed_read(k);
  if jsonb_array_length(r -> 'items') <> 1 then raise exception 'items: %', r -> 'items'; end if;
  if jsonb_array_length(r -> 'calls') <> 1 then raise exception 'calls: wanted 1 (own, booked, inside the window), got %', r -> 'calls'; end if;
  if r -> 'calls' -> 0 ->> 'n' <> 'Aoife B.' then raise exception 'the name should be cut to Aoife B., got %', r -> 'calls' -> 0 ->> 'n'; end if;
  if r -> 'calls' -> 0 ->> 'l' <> 'Form check' or (r -> 'calls' -> 0 ->> 'mins')::int <> 20 then
    raise exception 'the call should carry its label and length: %', r -> 'calls' -> 0;
  end if;
  if (select array_agg(x order by x) from jsonb_object_keys(r -> 'calls' -> 0) x) <> array['at', 'id', 'l', 'mins', 'n'] then
    raise exception 'a call carries more than it should: %', r -> 'calls' -> 0;
  end if;

  -- a wrong key, a malformed one, or none, says nothing
  if public.cal_feed_read(repeat('0', 64)) is not null then raise exception 'an unknown key opened something'; end if;
  if public.cal_feed_read('x') is not null then raise exception 'a malformed key opened something'; end if;
  if public.cal_feed_read(null) is not null then raise exception 'no key opened something'; end if;

  -- a new address replaces the old one at once, and keeps the list
  k2 := public.cal_feed_make();
  if k2 = k then raise exception 'a new key should differ'; end if;
  if public.cal_feed_read(k) is not null then raise exception 'the old key still works'; end if;
  if jsonb_array_length(public.cal_feed_read(k2) -> 'items') <> 1 then raise exception 'the list was lost with the new key'; end if;

  -- another coach cannot change or end this coach's address
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ca1b');
  perform public.cal_feed_drop();
  if public.cal_feed_put('[]'::jsonb) then raise exception 'another coach wrote a list with no address of their own'; end if;
  if public.cal_feed_read(k2) is null then raise exception 'another coach turned this address off'; end if;

  -- turning it off: the address stops and the list is gone
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ca1a');
  perform public.cal_feed_drop();
  if public.cal_feed_read(k2) is not null then raise exception 'the address works after turning off'; end if;
  if exists (select 1 from public.cal_feeds f where f.user_id = '00000000-0000-0000-0000-00000000ca1a') then
    raise exception 'the list was kept after turning off';
  end if;
end;
$$;

-- nobody reads the table through the API, and a visitor cannot make or fill an address
set local role anon;
do $$
begin
  begin
    perform 1 from public.cal_feeds;
    raise exception 'anon read cal_feeds';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cal_feed_make();
    raise exception 'anon made an address';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cal_feed_put('[]'::jsonb);
    raise exception 'anon wrote a list';
  exception when insufficient_privilege then null;
  end;
  -- but a calendar app, with no sign-in, may ask with a key
  perform public.cal_feed_read(repeat('0', 64));
end;
$$;
reset role;
set local role authenticated;
do $$
begin
  begin
    perform 1 from public.cal_feeds;
    raise exception 'a signed-in person read cal_feeds';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

select 'all checks passed';
rollback;
