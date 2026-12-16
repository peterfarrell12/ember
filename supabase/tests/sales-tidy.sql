-- Sales, round 4: keeping a pipeline tidy. People brought in from a file, two leads joined into one, and one
-- thing done to several at once: what each does, and that only the owner of the workspace can.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-tidy.sql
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
  ('00000000-0000-0000-0000-0000000008a1', 'owner@tidy.invalid'),
  ('00000000-0000-0000-0000-0000000008a2', 'setter@tidy.invalid'),
  ('00000000-0000-0000-0000-0000000008a3', 'other@tidy.invalid');
-- a seat in the workspace: the Sales table while it exists, the team's roles once the Team area has replaced it
create function pg_temp.seat(p_ws uuid, p_user uuid, p_code text, p_name text, p_setter boolean, p_closer boolean)
returns void language plpgsql as $$
declare
  t uuid;
begin
  if to_regclass('public.coach_sales_seats') is not null then
    execute 'insert into public.coach_sales_seats (ws, user_id, code, name, setter, closer, status, joined_at)
             values ($1, $2, $3, $4, $5, $6, ''active'', now())'
      using p_ws, p_user, p_code, p_name, p_setter, p_closer;
    return;
  end if;
  execute 'select id from public.coach_teams where owner_id = $1' into t using p_ws;
  if t is null then
    execute 'insert into public.coach_teams (owner_id, name, owner_name) values ($1, ''Sales test'', ''Owner'') returning id'
      into t using p_ws;
  end if;
  execute 'insert into public.coach_team_members (team_id, coach_id, code, name, roles, status, joined_at)
           values ($1, $2, $3, $4, $5, ''active'', now())'
    using t, p_user, rpad(p_code, 8, '0'), p_name,
      array_remove(array[case when p_setter then 'setter' end, case when p_closer then 'closer' end], null);
end;
$$;
select pg_temp.seat('00000000-0000-0000-0000-0000000008a1', '00000000-0000-0000-0000-0000000008a2', 'STD1', 'Sam Setter', true, false);

do $$
declare
  u_owner constant text := '00000000-0000-0000-0000-0000000008a1';
  u_setter constant text := '00000000-0000-0000-0000-0000000008a2';
  u_other constant text := '00000000-0000-0000-0000-0000000008a3';
  r jsonb;
  a uuid;
  b uuid;
  c uuid;
  x uuid;
  n integer;
  rows_ jsonb := '[
    {"first":"Fiona","last":"Daly","email":"fiona@tidy.invalid","phone":"087 555 0101","src":"event","tag":"expo","note":"Met at the expo","at":"2026-11-02","tags":["expo"],"handle":"@fiona.tt","tz":"Europe/London"},
    {"first":"","email":"noname@tidy.invalid"},
    {"first":"Gary","email":"not an email"},
    {"first":"Aoife again","email":"AOIFE@tidy.invalid"},
    {"first":"Fiona D","phone":"+353 87 555 0101"},
    {"first":"Hugh","at":"2999-01-01","tz":"Mars/Olympus"}
  ]';
begin
  perform pg_temp.as_user(u_owner);
  a := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Aoife","email":"aoife@tidy.invalid","src":"ig","tags":["runner"]}') ->> 'id')::uuid;

  -- ---- bringing people in from a file ----
  perform pg_temp.as_user(u_setter);
  if not pg_temp.refused(format('select public.sales_leads_import(%L, %L)', u_owner, rows_), 'not_allowed') then
    raise exception 'a setter brought a file in'; end if;
  perform pg_temp.as_user(u_other);
  if not pg_temp.refused(format('select public.sales_leads_import(%L, %L)', u_owner, rows_), 'not_allowed') then
    raise exception 'a stranger brought a file in'; end if;
  perform pg_temp.as_user(u_owner);
  if not pg_temp.refused(format('select public.sales_leads_import(%L, %L)', u_owner, '{"first":"x"}'), 'bad_list') then
    raise exception 'something that is not a list was taken'; end if;
  r := public.sales_leads_import(u_owner::uuid, rows_);
  if (r ->> 'added')::int <> 2 then raise exception 'two of the six are new people: %', r; end if;
  if r -> 'bad' <> '[1, 2]'::jsonb then raise exception 'no name and a bad email are said by their row: %', r; end if;
  if r -> 'same' <> '[3, 4]'::jsonb then
    raise exception 'someone already there, and someone twice in the file, are not added again: %', r; end if;
  reset role;
  select id into b from public.coach_leads where ws = u_owner::uuid and first = 'Fiona';
  if (select count(*) from public.coach_leads where ws = u_owner::uuid) <> 3 then raise exception 'the wrong number of leads'; end if;
  if not (select imported and kind = 'new' and src = 'event' and src_tag = 'expo' and setter = u_owner::uuid
            and created_at::date = date '2026-11-02' and last_line = 'Met at the expo' and tags = '{expo}'
            from public.coach_leads where id = b) then
    raise exception 'the lead brought in is not as the file gave it'; end if;
  if not (select handle = '@fiona.tt' and tz = 'Europe/London' from public.coach_leads where id = b) then
    raise exception 'the second account and the time zone did not come in'; end if;
  if (select tz from public.coach_leads where ws = u_owner::uuid and first = 'Hugh') <> '' then
    raise exception 'a time zone nobody knows was kept as typed'; end if;
  if (select body ->> 'how' from public.coach_lead_events where lead_id = b and kind = 'created') <> 'import' then
    raise exception 'the timeline does not say they came from a file'; end if;
  -- a day to come is not a day they came in, and being in the file wrote nothing on the person already there
  if (select created_at::date from public.coach_leads where ws = u_owner::uuid and first = 'Hugh') <> current_date then
    raise exception 'a day to come was taken'; end if;
  if exists (select 1 from public.coach_lead_events where lead_id = a and kind = 'again') then
    raise exception 'a file wrote on someone already there'; end if;

  -- ---- two leads who are one person ----
  perform pg_temp.as_user(u_owner);
  c := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Aoife","last":"Byrne","phone":"085 111 2222","src":"ref","value":"900","note":"Rang about the 12 weeks","tags":["mum"]}') ->> 'id')::uuid;
  perform public.sales_task_save(c, null, jsonb_build_object('what', 'Ring her back', 'due', current_date + 1));
  perform public.sales_lead_move(c, public.sales_stage_of(u_owner::uuid, 'won'), '{"value":"900"}');
  reset role;
  update public.coach_leads set created_at = now() - interval '9 days' where id = c;
  perform pg_temp.as_user(u_setter);
  if not pg_temp.refused(format('select public.sales_lead_merge(%L, %L)', a, c), 'not_found') then
    raise exception 'a setter joined two leads'; end if;
  perform pg_temp.as_user(u_owner);
  if not pg_temp.refused(format('select public.sales_lead_merge(%L, %L)', a, a), 'not_found') then
    raise exception 'a lead was joined to itself'; end if;
  perform public.sales_lead_merge(a, c);
  reset role;
  if exists (select 1 from public.coach_leads where id = c) then raise exception 'the second lead is still there'; end if;
  if not (select last = 'Byrne' and email = 'aoife@tidy.invalid' and phone = '085 111 2222' and value = 900
            and src = 'ref' and tags @> '{runner,mum}' and kind = 'new' and created_at < now() - interval '8 days'
            from public.coach_leads where id = a) then
    raise exception 'the first lead did not take what the second had: %', (select to_jsonb(l) from public.coach_leads l where id = a); end if;
  if (select count(*) from public.coach_lead_tasks where lead_id = a) <> 1
     or (select count(*) from public.coach_sales where lead_id = a) <> 1
     or not exists (select 1 from public.coach_lead_events where lead_id = a and kind = 'note')
     or (select body ->> 'n' from public.coach_lead_events where lead_id = a and kind = 'merged') <> 'Aoife Byrne' then
    raise exception 'the follow-up, the sale and the timeline did not all move'; end if;
  if (select deleted from public.coach_sales_settings where ws = u_owner::uuid) is distinct from 0
     and (select deleted from public.coach_sales_settings where ws = u_owner::uuid) is not null then
    raise exception 'a join was counted as a person deleted'; end if;
  -- two sales that both count are not joined
  perform pg_temp.as_user(u_owner);
  x := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Ian"}') ->> 'id')::uuid;
  perform public.sales_lead_move(x, public.sales_stage_of(u_owner::uuid, 'won'), '{}');
  if not pg_temp.refused(format('select public.sales_lead_merge(%L, %L)', a, x), 'two_sales') then
    raise exception 'two sales were joined'; end if;

  -- ---- one thing done to several ----
  perform pg_temp.as_user(u_setter);
  if not pg_temp.refused(format('select public.sales_leads_bulk(%L, %L, %L)', u_owner, array[a, b], '{"do":"tag","tag":"x"}'), 'not_allowed') then
    raise exception 'a setter changed several at once'; end if;
  perform pg_temp.as_user(u_owner);
  if not pg_temp.refused(format('select public.sales_leads_bulk(%L, %L, %L)', u_owner, array[a, b], '{"do":"burn"}'), 'bad_do') then
    raise exception 'something outside the list was done'; end if;
  n := public.sales_leads_bulk(u_owner::uuid, array[a, b, x], '{"do":"tag","tag":"january"}');
  if n <> 3 then raise exception 'three were tagged, not %', n; end if;
  n := public.sales_leads_bulk(u_owner::uuid, array[a, b], '{"do":"tag","tag":"january"}');
  if n <> 0 then raise exception 'a tag already there was added again'; end if;
  n := public.sales_leads_bulk(u_owner::uuid, array[a], '{"do":"untag","tag":"january"}');
  if n <> 1 then raise exception 'the tag was not taken off'; end if;
  n := public.sales_leads_bulk(u_owner::uuid, array[a, b], jsonb_build_object('do', 'assign', 'setter', u_setter));
  reset role;
  if n <> 2 or (select count(*) from public.coach_leads where id in (a, b) and setter = u_setter::uuid) <> 2 then
    raise exception 'two were not handed to the setter'; end if;
  perform pg_temp.as_user(u_owner);
  -- someone not in the team: each is refused, nothing changes, and it is not an error for the list
  n := public.sales_leads_bulk(u_owner::uuid, array[a, b], jsonb_build_object('do', 'assign', 'setter', u_other));
  if n <> 0 then raise exception 'leads were handed to a stranger'; end if;
  -- a stage that needs something takes it the same way a single move does
  if not pg_temp.refused(format('select public.sales_leads_bulk(%L, %L, %L)', u_owner, array[a], '{"do":"stage","to":"nowhere"}'), 'no_stage') then
    raise exception 'a stage that does not exist was taken'; end if;
  n := public.sales_leads_bulk(u_owner::uuid, array[a, b], jsonb_build_object('do', 'stage', 'to', public.sales_stage_of(u_owner::uuid, 'lost')));
  if n <> 0 then raise exception 'lost without a reason was taken for %', n; end if;
  n := public.sales_leads_bulk(u_owner::uuid, array[a, b], jsonb_build_object('do', 'stage', 'to', public.sales_stage_of(u_owner::uuid, 'lost'), 'why', 'price'));
  reset role;
  if n <> 2 or (select count(*) from public.coach_leads where id in (a, b) and kind = 'lost' and lost_reason = 'price') <> 2 then
    raise exception 'two were not moved to lost with the reason'; end if;
  -- someone who said yes is never moved with a group
  perform pg_temp.as_user(u_owner);
  update public.coach_leads set kind = 'won', stage = public.sales_stage_of(u_owner::uuid, 'won') where id = a;
  n := public.sales_leads_bulk(u_owner::uuid, array[a], jsonb_build_object('do', 'stage', 'to', public.sales_stage_of(u_owner::uuid, 'lost'), 'why', 'price'));
  reset role;
  if n <> 0 or (select kind from public.coach_leads where id = a) <> 'won' then
    raise exception 'someone who said yes was moved with a group'; end if;
  update public.coach_leads set kind = 'lost', stage = public.sales_stage_of(u_owner::uuid, 'lost') where id = a;
  -- another workspace's leads are never touched
  perform pg_temp.as_user(u_other);
  x := (public.sales_lead_save(u_other::uuid, null, '{"first":"Theirs"}') ->> 'id')::uuid;
  perform pg_temp.as_user(u_owner);
  n := public.sales_leads_bulk(u_owner::uuid, array[x, b], '{"do":"delete"}');
  reset role;
  if n <> 1 or not exists (select 1 from public.coach_leads where id = x) or exists (select 1 from public.coach_leads where id = b) then
    raise exception 'delete took the wrong leads'; end if;
  if (select deleted from public.coach_sales_settings where ws = u_owner::uuid) <> 1 then
    raise exception 'the person deleted was not counted'; end if;

  -- nobody signed out can run any of it
  if has_function_privilege('anon', 'public.sales_leads_import(uuid, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.sales_lead_merge(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.sales_leads_bulk(uuid, uuid[], jsonb)', 'execute') then
    raise exception 'a function is open to someone signed out'; end if;
end;
$$;

select 'all checks passed' as result;
rollback;
