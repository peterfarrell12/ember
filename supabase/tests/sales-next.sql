-- Sales, the researched feature set: time to first reply in working time, the show rate said exactly, and
-- what follows in the same wave. Every rule here is the database's; the app's stand-in is held to the same
-- cases in web/test/salesreport.test.mjs.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-next.sql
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
  ('00000000-0000-0000-0000-0000000009a1', 'owner@next.invalid'),
  ('00000000-0000-0000-0000-0000000009a2', 'stranger@next.invalid');

do $$
declare
  u_owner constant text := '00000000-0000-0000-0000-0000000009a1';
  ws constant uuid := '00000000-0000-0000-0000-0000000009a1';
  r jsonb;
  x jsonb;
  a uuid;
  b uuid;
  c uuid;
  d uuid;
  e uuid;
  -- Monday 14 December 2026, nine in the morning in Dublin (UTC in winter)
  mon constant timestamptz := '2026-12-14 09:00:00+00';
begin
  perform pg_temp.as_user(u_owner);

  -- ---- working minutes: Monday to Friday, nine to six, until the owner says otherwise ----
  assert public.sales_work_mins(ws, mon + interval '1 hour', mon + interval '105 minutes') = 45, 'inside the day, minute for minute';
  assert public.sales_work_mins(ws, mon + interval '8 hours 30 minutes', mon + interval '24 hours 30 minutes') = 60, 'overnight is not counted';
  assert public.sales_work_mins(ws, mon - interval '3 days' + interval '8 hours', mon + interval '1 hour') = 120, 'nor the weekend';
  assert public.sales_work_mins(ws, mon - interval '2 days', mon - interval '1 day') = 0, 'a weekend enquiry has no clock yet';
  assert public.sales_work_mins(ws, mon, mon - interval '1 hour') = 0, 'nothing backwards';
  assert public.sales_work_mins(ws, '2026-06-15 07:00:00+00', '2026-06-15 08:30:00+00') = 30, 'summer time: nine in Dublin is eight UTC';
  assert (public.sales_reply_set(ws) ->> 'mins')::int = 60, 'an hour until set';

  -- the owner's own hours: Saturday and Sunday, ten to two, in London
  perform public.sales_settings_save('{"reply":{"mins":15,"days":[5,6,9],"from":"10:00","to":"14:00"},"tz":"Europe/London"}');
  r := public.sales_reply_set(ws);
  assert (r ->> 'mins')::int = 15 and r -> 'days' = '[5,6]'::jsonb and r ->> 'from' = '10:00' and r ->> 'tz' = 'Europe/London', 'the owner''s hours, cleaned';
  assert public.sales_work_mins(ws, mon, mon + interval '9 hours') = 0, 'a Monday is not a working day now';
  assert public.sales_work_mins(ws, mon - interval '2 days', mon - interval '1 day') = 240, 'a Saturday is';
  perform public.sales_settings_save('{"reply":{"mins":1,"from":"18:00","to":"09:00","days":"x"}}');
  r := public.sales_reply_set(ws);
  assert (r ->> 'mins')::int = 5 and r ->> 'from' = '09:00' and r ->> 'to' = '18:00' and r -> 'days' = '[0,1,2,3,4]'::jsonb, 'anything unsound falls back';
  perform public.sales_settings_save('{}');

  -- ---- first replies and the show rate, from sales_figures ----
  a := (public.sales_lead_save(ws, null, '{"first":"Aoife","src":"ig"}') ->> 'id')::uuid;
  b := (public.sales_lead_save(ws, null, '{"first":"Brian","src":"ig"}') ->> 'id')::uuid;
  c := (public.sales_lead_save(ws, null, '{"first":"Cara","src":"ref"}') ->> 'id')::uuid;
  d := (public.sales_lead_save(ws, null, '{"first":"Dan","src":"ref"}') ->> 'id')::uuid;
  e := (public.sales_lead_save(ws, null, '{"first":"Eve","src":"ref"}') ->> 'id')::uuid;
  update public.coach_leads set created_at = mon where id in (a, b);
  update public.coach_leads set created_at = mon + interval '1 hour' where id = c;
  update public.coach_leads set created_at = mon + interval '2 hours' where id = d;
  update public.coach_leads set created_at = mon, imported = true where id = e;
  -- answered after 60, 180 and 30 working minutes; Dan not yet; Eve was imported, so her arrival was not seen
  update public.coach_leads set first_touch = mon + interval '1 hour' where id = a;
  update public.coach_leads set first_touch = mon + interval '3 hours' where id = b;
  update public.coach_leads set first_touch = mon + interval '90 minutes' where id = c;
  update public.coach_leads set first_touch = mon + interval '12 minutes' where id = e;
  r := public.sales_figures(ws, '2026-12-14', '2026-12-14', '');
  x := r -> 'rows' -> 0;
  assert (x ->> 'leads')::int = 5 and (x ->> 'contacted')::int = 4, 'five came in, four answered';
  assert (x ->> 'replied')::int = 3 and (x ->> 'replyMed')::int = 60, 'three timed, the middle one an hour';
  r := public.sales_figures(ws, '2026-12-14', '2026-12-14', 'src');
  assert (select (y ->> 'replyMed')::int from jsonb_array_elements(r -> 'rows') y where y ->> 'k' = 'ig') = 120, 'by source: the middle of 60 and 180';
  assert (select (y ->> 'replyMed')::int from jsonb_array_elements(r -> 'rows') y where y ->> 'k' = 'ref') = 30, 'and 30 for the other';
  r := public.sales_figures(ws, '2026-11-01', '2026-11-30', '');
  assert (r -> 'rows' -> 0 ->> 'replied')::int = 0 and r -> 'rows' -> 0 -> 'replyMed' = 'null'::jsonb, 'nobody answered, no time said';

  -- a call booked for someone nobody had answered is their first reply; it never moves an earlier one
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at) values (d, ws, mon + interval '3 hours', mon + interval '150 minutes');
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at) values (a, ws, mon + interval '4 hours', mon + interval '5 hours');
  assert (select first_touch from public.coach_leads where id = d) = mon + interval '150 minutes', 'booking a call answers them';
  assert (select first_touch from public.coach_leads where id = a) = mon + interval '1 hour', 'the first reply stays the first';

  -- showed out of showed and no shows: no answer yet, and a call still to come, are in neither
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at, outcome, outcome_at) values
    (b, ws, mon + interval '5 hours', mon, 'showed', now()),
    (c, ws, mon + interval '6 hours', mon, 'no_show', now());
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at) values (e, ws, now() + interval '2 days', now());
  r := public.sales_figures(ws, '2026-12-14', (now() + interval '3 days')::date, '');
  x := r -> 'rows' -> 0;
  assert (x ->> 'due')::int = 5 and (x ->> 'showed')::int = 1 and (x ->> 'noshow')::int = 1 and (x ->> 'noout')::int = 2,
    'five due: one showed, one did not, two unanswered, one to come';

  -- a stranger still reads nothing, and nobody calls the helpers directly
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000009a2');
  assert pg_temp.refused(format('select public.sales_figures(%L, %L, %L)', ws, '2026-12-14', '2026-12-14'), 'not_allowed'), 'a stranger reads no figures';
  set local role authenticated;
  assert pg_temp.refused(format('select public.sales_work_mins(%L, now(), now())', ws), 'permission denied'), 'nor the working clock';
  assert pg_temp.refused(format('select public.sales_reply_set(%L)', ws), 'permission denied'), 'nor the hours';
  reset role;
end;
$$;

select 'all checks passed' as result;
rollback;
