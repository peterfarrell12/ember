-- Sales, rebuilt (round 1): booking in one step (sales_call_type_quick).
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-quick.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.refused(q text, why text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm like '%' || why || '%';
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000ab1', 'owner@quick.invalid'),
  ('00000000-0000-0000-0000-000000000ab2', 'stranger@quick.invalid');
insert into public.ember_settings (key, value) values ('sales_public', 'true')
  on conflict (key) do update set value = excluded.value;

do $$
declare
  w constant uuid := '00000000-0000-0000-0000-000000000ab1';
  r jsonb;
  b jsonb;
begin
  perform pg_temp.as_user(w::text);

  -- nothing set up yet: one press gives a kind of call, its hours, a time zone and the page switched on
  r := public.sales_call_type_quick(20, '{"1": [["09:00", "12:00"]], "3": [["14:00", "17:00"]]}', 'Free chat',
                                    'A short call to see if we are a fit.', 'Europe/Dublin');
  assert (r ->> 'ok')::boolean and r ->> 'type_id' = 'quick', 'it answers with the type';
  assert (r ->> 'booking')::boolean, 'with Ember''s switch on, a visitor can now book';
  assert (r ->> 'hours')::boolean, 'the hours were written';
  b := public.sales_settings(w);
  assert b #>> '{calls,tz}' = 'Europe/Dublin', 'time zone set';
  assert b #> '{calls,week,1}' = '[["09:00","12:00"]]'::jsonb, 'Monday''s hours kept';
  assert b #>> '{pub,on}' = 'true', 'booking page on';
  assert jsonb_array_length(b #> '{calls,types}') = 1, 'one kind of call';
  assert public.sales_call_type(w, 'quick') ->> 'mins' = '20', 'twenty minutes, as the booking reads it';
  assert public.sales_call_type(w, 'quick') ->> 'n' = 'Free chat', 'its name';
  assert b #>> '{calls,types,0,about}' = 'A short call to see if we are a fit.', 'its line';

  -- a second press changes the length, keeps the name and never overwrites the hours unasked
  r := public.sales_call_type_quick(45, '{"5": [["10:00", "11:00"]]}', null, null, 'America/New_York');
  b := public.sales_settings(w);
  assert not (r ->> 'hours')::boolean, 'hours already set: left alone';
  assert b #> '{calls,week,5}' is null and b #> '{calls,week,1}' is not null, 'the old hours stand';
  assert b #>> '{calls,tz}' = 'Europe/Dublin', 'a time zone already set is kept';
  assert public.sales_call_type(w, 'quick') ->> 'mins' = '45', 'the length moved';
  assert public.sales_call_type(w, 'quick') ->> 'n' = 'Free chat', 'the name stayed';
  assert jsonb_array_length(b #> '{calls,types}') = 1, 'still one kind, not two';

  -- asked to replace, the hours are replaced; lengths are held to 5..240
  r := public.sales_call_type_quick(999, '{"5": [["10:00", "11:00"]]}', null, null, null, true);
  b := public.sales_settings(w);
  assert b #> '{calls,week}' = '{"5": [["10:00","11:00"]]}'::jsonb, 'replaced when asked';
  assert public.sales_call_type(w, 'quick') ->> 'mins' = '240', 'capped';

  -- other settings survive (sales_settings_save would have replaced them)
  update public.coach_sales_settings s set body = s.body || '{"offers": [{"id": "o1", "n": "12 weeks"}]}' where s.ws = w;
  perform public.sales_call_type_quick(30);
  assert public.sales_settings(w) #>> '{offers,0,n}' = '12 weeks', 'offers untouched';

  -- bad hours are refused whole
  assert pg_temp.refused($q$select public.sales_call_type_quick(30, '{"7": [["09:00","10:00"]]}')$q$, 'bad_week'), 'no eighth day';
  assert pg_temp.refused($q$select public.sales_call_type_quick(30, '{"1": [["10:00","09:00"]]}')$q$, 'bad_week'), 'from before to';
  assert pg_temp.refused($q$select public.sales_call_type_quick(30, '{"1": [["9am","10:00"]]}')$q$, 'bad_week'), 'HH:MM only';
  assert pg_temp.refused('select public.sales_call_type_quick(null)', 'bad_length'), 'a length is needed';

  -- eight kinds already and no quick one: refused
  update public.coach_sales_settings s
     set body = jsonb_set(s.body, '{calls,types}',
                          (select jsonb_agg(jsonb_build_object('id', 'c' || g, 'n', 'Call ' || g)) from generate_series(1, 8) g))
   where s.ws = w;
  assert pg_temp.refused('select public.sales_call_type_quick(30)', 'too_many'), 'nine kinds is too many';

  -- someone else cannot write it for another workspace (they only ever write their own)
  perform pg_temp.as_user('00000000-0000-0000-0000-000000000ab2');
  perform public.sales_call_type_quick(15);
  assert public.sales_settings(w) #> '{calls,types}' @> '[{"id": "c1"}]', 'the owner''s settings untouched';
  assert public.sales_call_type('00000000-0000-0000-0000-000000000ab2', 'quick') is not null, 'the stranger got their own';

  set local role authenticated;
  assert pg_temp.refused($q$select public.sales_week_clean('{}')$q$, 'permission denied'), 'the cleaner is the server''s';
  reset role;
end;
$$;

select 'all checks passed' as result;
rollback;
