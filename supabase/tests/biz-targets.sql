-- Coach Command's targets and settings on the server (20270209100000_biz_targets.sql): who may read and write
-- them, what is checked, and that a target which has graded a week or month can never change.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/biz-targets.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
-- the error a call raises, or 'ok'
create function pg_temp.err(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlerrm;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000b101', 'owner@test.invalid'),
  ('00000000-0000-0000-0000-00000000b102', 'setter@test.invalid'),
  ('00000000-0000-0000-0000-00000000b103', 'stranger@test.invalid');
insert into public.coach_teams (id, owner_id, name, owner_name) values
  ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000b101', 'Team', 'Owner');
insert into public.coach_team_members (team_id, coach_id, code, name, status, joined_at, roles) values
  ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000b102', 'BSET01', 'Setter', 'active', now(),
   array['setter']);

do $$
declare
  wk date := date_trunc('week', (now() at time zone 'Europe/Dublin')::date)::date;
  mo date := date_trunc('month', (now() at time zone 'Europe/Dublin')::date)::date;
  old_w date := wk - 14;
  j jsonb;
  e text;
  tg jsonb;
begin
  -- nobody reads the tables themselves
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000b101');
  set local role authenticated;
  e := pg_temp.err('select 1 from public.biz_targets');
  if e = 'ok' then raise exception 'the targets table is not readable through the API'; end if;
  reset role;

  -- the first put carries over what the app held, a target from a fortnight ago included
  tg := jsonb_build_array(
    jsonb_build_object('k', 'leads', 'per', 'w', 'v', 10, 'from', old_w),
    jsonb_build_object('k', 'won', 'per', 'm', 'v', 4, 'from', mo));
  j := public.biz_targets_put(jsonb_build_object('on', 100, 'close', 80, 'days', jsonb_build_array(0, 1, 2, 3, 4),
                                                 'cur', 'EUR', 'tz', 'Europe/Dublin'), tg);
  if jsonb_array_length(j -> 'tg') <> 2 then raise exception 'carried over both targets: %', j; end if;
  if j -> 'set' ->> 'tz' <> 'Europe/Dublin' or (j -> 'set' ->> 'close')::int <> 80 then
    raise exception 'settings kept: %', j;
  end if;

  -- a target that has graded a week cannot be changed or taken away
  e := pg_temp.err(format($q$select public.biz_targets_put(null, %L::jsonb)$q$, jsonb_build_array(
    jsonb_build_object('k', 'leads', 'per', 'w', 'v', 12, 'from', old_w),
    jsonb_build_object('k', 'won', 'per', 'm', 'v', 4, 'from', mo))));
  if e <> 'past_target' then raise exception 'a graded target changed: %', e; end if;
  e := pg_temp.err(format($q$select public.biz_targets_put(null, %L::jsonb)$q$, jsonb_build_array(
    jsonb_build_object('k', 'won', 'per', 'm', 'v', 4, 'from', mo))));
  if e <> 'past_target' then raise exception 'a graded target removed: %', e; end if;

  -- once kept here, a new target never counts from a week gone by
  e := pg_temp.err(format($q$select public.biz_targets_put(null, %L::jsonb)$q$, tg || jsonb_build_array(
    jsonb_build_object('k', 'calls', 'per', 'w', 'v', 5, 'from', old_w))));
  if e <> 'past_target' then raise exception 'a new target back-dated: %', e; end if;

  -- a change counts from next week; this month's target can be corrected while the month runs
  j := public.biz_targets_put(null, jsonb_build_array(
    jsonb_build_object('k', 'leads', 'per', 'w', 'v', 10, 'from', old_w),
    jsonb_build_object('k', 'leads', 'per', 'w', 'v', 14, 'from', wk + 7),
    jsonb_build_object('k', 'won', 'per', 'm', 'v', 6, 'from', mo)));
  if jsonb_array_length(j -> 'tg') <> 3 then raise exception 'a change kept beside the old: %', j; end if;
  if not (j -> 'tg') @> jsonb_build_array(jsonb_build_object('k', 'won', 'per', 'm', 'v', 6, 'from', mo)) then
    raise exception 'this month corrected: %', j;
  end if;

  -- a week starts on a Monday, a month on the 1st; nothing else is taken
  e := pg_temp.err(format($q$select public.biz_targets_put(null, %L::jsonb)$q$, jsonb_build_array(
    jsonb_build_object('k', 'leads', 'per', 'w', 'v', 3, 'from', wk + 1))));
  if e <> 'bad_targets' then raise exception 'a week from a Tuesday: %', e; end if;
  e := pg_temp.err($q$select public.biz_targets_put(null, '[{"k":"leads","per":"w","v":-1,"from":"2027-01-04"}]')$q$);
  if e <> 'bad_targets' then raise exception 'a negative target: %', e; end if;
  e := pg_temp.err($q$select public.biz_targets_put(null, '[{"k":"Leads; drop","per":"w","v":1,"from":"2027-01-04"}]')$q$);
  if e <> 'bad_targets' then raise exception 'an odd key: %', e; end if;
  e := pg_temp.err($q$select public.biz_targets_put('{"on":100,"close":80,"days":[0],"cur":"EUR","tz":"Mars/Base"}', null)$q$);
  if e <> 'bad_time_zone' then raise exception 'an unknown time zone: %', e; end if;
  e := pg_temp.err($q$select public.biz_targets_put('{"on":100,"close":80,"days":[],"cur":"EUR","tz":"Europe/Dublin"}', null)$q$);
  if e <> 'bad_setting' then raise exception 'no working days: %', e; end if;
  -- Close is held under On target, never refused
  j := public.biz_targets_put('{"on":90,"close":95,"days":[0,1,2,3,4,5],"cur":"GBP","tz":"Europe/London"}', null);
  if (j -> 'set' ->> 'close')::int <> 89 or j -> 'set' ->> 'cur' <> 'GBP' then raise exception 'close held: %', j; end if;

  -- a setter in the workspace reads them for the Sales report, and cannot write them
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000b102');
  j := public.biz_targets_get('00000000-0000-0000-0000-00000000b101');
  if jsonb_array_length(j -> 'tg') <> 3 then raise exception 'a setter reads the targets: %', j; end if;
  j := public.biz_targets_put(null, '[]');
  if jsonb_array_length(j -> 'tg') <> 0 then raise exception 'a setter writes only their own: %', j; end if;
  j := public.biz_targets_get('00000000-0000-0000-0000-00000000b101');
  if jsonb_array_length(j -> 'tg') <> 3 then raise exception 'the owner''s targets untouched: %', j; end if;

  -- a stranger reads nothing
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000b103');
  e := pg_temp.err($q$select public.biz_targets_get('00000000-0000-0000-0000-00000000b101')$q$);
  if e <> 'not_yours' then raise exception 'a stranger read the targets: %', e; end if;
  j := public.biz_targets_get();
  if j -> 'set' <> 'null'::jsonb or jsonb_array_length(j -> 'tg') <> 0 then raise exception 'nothing of their own yet: %', j; end if;

  -- signed out, nothing
  perform pg_temp.as_user('');
  e := pg_temp.err('select public.biz_targets_get()');
  if e = 'ok' then raise exception 'signed out read targets'; end if;
end;
$$;

select 'all checks passed';
rollback;
