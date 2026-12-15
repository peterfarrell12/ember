-- Sales, round 2: calls a lead can book, and the lead's own side (owner's approval, 15 December 2026, of
-- "Sales area: the build plan": https://claude.ai/artifact/Vp5odfLwuf5fdM2dN8Lo8u).
--
-- What it adds:
--   * Call types and availability, kept in the workspace's settings (body.calls): a type has a length, a
--     gap before and after, how much notice it needs and how far ahead it can be booked; availability is
--     hours by weekday in the owner's time zone, with days off. Open times are worked out here, in one
--     function, so the team's sheet and the lead's page can never disagree.
--   * A call booked by the team for a lead (sales_call_book), moved or called off, with the task to confirm
--     it the day before. A time is never given twice: booking takes a lock on the workspace first.
--   * The lead's own pages, which need no account: the booking page, the enquiry form, their own link to
--     move or cancel a call, and a form sent to them by private link (sales_pub_*; these are the only
--     sales functions someone signed out may call).
--   * coach_lead_forms: a form sent to one lead, answered once.
--
-- The rules that hold:
--   * The public pages are OFF until Ember's owner switches them on (ember_settings 'sales_public'), because
--     the consent line they carry is his to approve; a coach also has a switch of their own (body.pub.on).
--     Off, every sales_pub_* function answers 'off' and writes nothing.
--   * A lead's link is a key only its holder has: only its hash is kept. It opens that one call or that one
--     form and nothing else about the workspace.
--   * Someone signed out is told a coach's name, photo, call types and open times, never who else has
--     booked, and never whether an email is already known (a booking by a known person is added to them).
--   * Nothing is sent to anyone by this file. Booking emails are added once the email sender exists.
--   * A health screening is never sent to a lead: its wording is for the coach and their insurer.

insert into public.ember_settings (key, value) values ('sales_public', 'false'::jsonb)
  on conflict (key) do nothing;

alter table public.coach_calls
  add column key_hash text,
  add column lead_tz  text not null default '' check (char_length(lead_tz) <= 40);
create unique index coach_calls_key on public.coach_calls (key_hash) where key_hash is not null;

create table public.coach_lead_forms (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.coach_leads on delete cascade,
  ws          uuid not null,
  -- the questions as they stood when it was sent: changing the form later changes nothing already asked
  form        jsonb not null check (pg_column_size(form) <= 24000),
  key_hash    text not null unique,
  created_by  uuid references auth.users on delete set null,
  created_at  timestamptz not null default now(),
  opened_at   timestamptz,
  answered_at timestamptz,
  answers     jsonb not null default '{}'::jsonb check (pg_column_size(answers) <= 24000)
);
create index coach_lead_forms_lead on public.coach_lead_forms (lead_id);
create index coach_lead_forms_ws on public.coach_lead_forms (ws, created_at);
alter table public.coach_lead_forms enable row level security;
revoke all on public.coach_lead_forms from anon, authenticated;

-- how often the public pages were used for a workspace, by the hour: a count, never who
create table public.coach_sales_hits (
  ws   uuid not null,
  hour timestamptz not null,
  what text not null check (what in ('book', 'enquire')),
  n    integer not null default 0,
  primary key (ws, hour, what)
);
alter table public.coach_sales_hits enable row level security;
revoke all on public.coach_sales_hits from anon, authenticated;

-- ---------- settings: call types and availability ----------
create function public.sales_settings(p_ws uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.body from public.coach_sales_settings s where s.ws = p_ws), '{}'::jsonb);
$$;
revoke all on function public.sales_settings(uuid) from public, anon, authenticated;

-- A time zone Postgres knows, else Europe/Dublin.
create function public.sales_tz(p text) returns text
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select z.name from pg_catalog.pg_timezone_names z where z.name = p limit 1), 'Europe/Dublin');
$$;
revoke all on function public.sales_tz(text) from public, anon, authenticated;

-- One call type of a workspace, made safe: every number inside its limits whatever the settings hold.
create function public.sales_call_type(p_ws uuid, p_type text) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', x ->> 'id',
    'n', left(coalesce(nullif(btrim(x ->> 'n'), ''), 'Call'), 40),
    'mins', least(greatest(coalesce(nullif(regexp_replace(coalesce(x ->> 'mins', ''), '\D', '', 'g'), '')::int, 30), 5), 240),
    'before', least(greatest(coalesce(nullif(regexp_replace(coalesce(x ->> 'before', ''), '\D', '', 'g'), '')::int, 0), 0), 120),
    'after', least(greatest(coalesce(nullif(regexp_replace(coalesce(x ->> 'after', ''), '\D', '', 'g'), '')::int, 0), 0), 120),
    'notice', least(greatest(coalesce(nullif(regexp_replace(coalesce(x ->> 'notice', ''), '\D', '', 'g'), '')::int, 12), 0), 336),
    'ahead', least(greatest(coalesce(nullif(regexp_replace(coalesce(x ->> 'ahead', ''), '\D', '', 'g'), '')::int, 21), 1), 90),
    'where', left(coalesce(x ->> 'where', ''), 40),
    'link', case when coalesce(x ->> 'link', '') ~ '^https://[^\s<>"]{4,250}$' then x ->> 'link' else '' end,
    'pub', (x ->> 'pub') is distinct from 'false',
    'qs', coalesce(x -> 'qs', '[]'::jsonb)
  )
  from jsonb_array_elements(case when jsonb_typeof(public.sales_settings(p_ws) #> '{calls,types}') = 'array'
         then public.sales_settings(p_ws) #> '{calls,types}' else '[]'::jsonb end) x
  where x ->> 'id' = p_type and (x ->> 'on') is distinct from 'false'
  limit 1;
$$;
revoke all on function public.sales_call_type(uuid, text) from public, anon, authenticated;

-- Is this stretch free of every other call of the workspace (with the gaps each asked for) and of the calls
-- the owner's clients have booked?
create function public.sales_free(p_ws uuid, p_from timestamptz, p_to timestamptz, p_not uuid default null)
  returns boolean
  language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.coach_calls c
     where c.ws = p_ws and c.cancelled_at is null and c.id is distinct from p_not
       and c.starts_at - make_interval(mins => coalesce((c.body ->> 'before')::int, 0)) < p_to
       and c.starts_at + make_interval(mins => c.mins + coalesce((c.body ->> 'after')::int, 0)) > p_from
  ) and not exists (
    select 1 from public.coach_slots s
     where s.coach_id = p_ws and s.booked_at is not null
       and s.starts_at < p_to and s.starts_at + make_interval(mins => s.mins) > p_from
  );
$$;
revoke all on function public.sales_free(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;

-- The times a call of this type can start, between two days in the owner's time zone. Hours come from
-- body.calls.week ({"1": [["09:00","13:00"]], ...}, 0 is Sunday), less the days off, less what is taken,
-- no sooner than the notice and no further ahead than the type allows. A start is every half hour (every
-- quarter for a call under half an hour).
create function public.sales_open_times(p_ws uuid, p_type text, p_from date, p_to date, p_not uuid default null)
  returns setof timestamptz
  language plpgsql stable security definer set search_path = ''
as $$
declare
  t jsonb := public.sales_call_type(p_ws, p_type);
  cal jsonb := coalesce(public.sales_settings(p_ws) -> 'calls', '{}'::jsonb);
  tz text := public.sales_tz(cal ->> 'tz');
  mins int;
  step int;
  d date;
  w jsonb;
  a time;
  b time;
  s timestamptz;
  first_ok timestamptz;
  last_ok timestamptz;
begin
  if t is null or jsonb_typeof(cal -> 'week') <> 'object' then return; end if;
  mins := (t ->> 'mins')::int;
  step := case when mins < 30 then 15 else 30 end;
  first_ok := now() + make_interval(hours => (t ->> 'notice')::int);
  last_ok := now() + make_interval(days => (t ->> 'ahead')::int);
  for d in select g::date from generate_series(greatest(p_from, (now() at time zone tz)::date)::timestamp,
                                               least(p_to, p_from + 62)::timestamp, interval '1 day') g
  loop
    continue when jsonb_typeof(cal -> 'off') = 'array' and (cal -> 'off') ? d::text;
    continue when jsonb_typeof(cal -> 'week' -> extract(dow from d)::int::text) <> 'array';
    for w in select x from jsonb_array_elements(cal -> 'week' -> extract(dow from d)::int::text) x
    loop
      continue when jsonb_typeof(w) <> 'array' or coalesce(w ->> 0, '') !~ '^[0-2][0-9]:[0-5][0-9]$'
        or coalesce(w ->> 1, '') !~ '^[0-2][0-9]:[0-5][0-9]$' or (w ->> 0) >= (w ->> 1) or (w ->> 0) > '23:59'
        or (w ->> 1) > '23:59';
      a := (w ->> 0)::time;
      b := (w ->> 1)::time;
      while a + make_interval(mins => mins) <= b and a + make_interval(mins => mins) > a loop
        s := (d + a) at time zone tz;
        if s >= first_ok and s <= last_ok
           and public.sales_free(p_ws, s - make_interval(mins => (t ->> 'before')::int),
                 s + make_interval(mins => mins + (t ->> 'after')::int), p_not) then
          return next s;
        end if;
        exit when a + make_interval(mins => step) <= a;
        a := a + make_interval(mins => step);
      end loop;
    end loop;
  end loop;
end;
$$;
revoke all on function public.sales_open_times(uuid, text, date, date, uuid) from public, anon, authenticated;

-- ---------- calls: the team's side ----------
create function public.sales_call_json(c public.coach_calls) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'lead', c.lead_id, 'type', c.type, 'n', coalesce(c.body ->> 'n', 'Call'), 'at', c.starts_at,
    'mins', c.mins, 'first', c.first, 'setter', c.setter, 'closer', c.closer, 'bookedAt', c.booked_at,
    'bookedBy', c.booked_by, 'by', coalesce(c.body ->> 'by', 'team'), 'movedAt', c.moved_at,
    'cancelledAt', c.cancelled_at, 'cancelledBy', nullif(c.cancelled_by, ''), 'outcome', c.outcome,
    'result', c.result, 'link', coalesce(c.body ->> 'link', ''), 'where', coalesce(c.body ->> 'where', ''),
    'answers', coalesce(c.body -> 'answers', '{}'::jsonb), 'leadTz', c.lead_tz,
    'name', (select btrim(l.first || ' ' || l.last) from public.coach_leads l where l.id = c.lead_id)
  );
$$;
revoke all on function public.sales_call_json(public.coach_calls) from public, anon, authenticated;

-- the calls of a workspace between two moments, for the leads the caller may see
create function public.sales_calls(p_ws uuid, p_from timestamptz, p_to timestamptz) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.sales_role(p_ws) is null then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(public.sales_call_json(c) order by c.starts_at)
                     from public.coach_calls c join public.coach_leads l on l.id = c.lead_id
                    where c.ws = p_ws and c.starts_at >= p_from and c.starts_at < p_to
                      and l.merged_into is null and public.sales_sees(l)), '[]'::jsonb);
end;
$$;

-- the open times a member of the team is offered when booking for a lead
create function public.sales_times(p_ws uuid, p_type text, p_from date, p_to date, p_not uuid default null)
  returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.sales_role(p_ws) is null then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(s order by s) from public.sales_open_times(p_ws, p_type, p_from, p_to, p_not) s),
                  '[]'::jsonb);
end;
$$;

-- What a booking does to the lead, whoever made it: the call row, the stage, the history and the task to
-- confirm it the day before. The caller has checked who may and whether the time is free.
create function public.sales_call_make(l public.coach_leads, t jsonb, p_at timestamptz, p_by text,
    p_answers jsonb, p_tz text, p_key_hash text, p_link text default null)
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  role text := public.sales_role(l.ws);
  tz text := public.sales_tz(public.sales_settings(l.ws) #>> '{calls,tz}');
  closer_ uuid := coalesce(l.closer, case when role in ('closer', 'both') then me end, l.ws);
  day_ date := (p_at at time zone tz)::date;
  id_ uuid;
  to_ text;
begin
  insert into public.coach_calls (lead_id, ws, type, booked_by, starts_at, mins, first, setter, closer, key_hash,
      lead_tz, body)
    values (l.id, l.ws, left(t ->> 'id', 16), me, p_at, (t ->> 'mins')::int,
      not exists (select 1 from public.coach_calls c where c.lead_id = l.id and c.cancelled_at is null),
      l.setter, closer_, p_key_hash, left(coalesce(p_tz, ''), 40),
      jsonb_strip_nulls(jsonb_build_object('n', t ->> 'n', 'by', p_by, 'before', (t ->> 'before')::int,
        'after', (t ->> 'after')::int, 'where', nullif(t ->> 'where', ''),
        'link', nullif(coalesce(p_link, t ->> 'link'), ''),
        'answers', case when jsonb_typeof(p_answers) = 'object' and p_answers <> '{}'::jsonb then p_answers end)))
    returning id into id_;
  perform public.sales_event(l.id, l.ws, 'call', jsonb_build_object('call', id_, 'n', t ->> 'n', 'at', p_at,
    'mins', (t ->> 'mins')::int, 'by', p_by));
  if l.kind in ('new', 'working', 'nurture', 'lost') then
    to_ := public.sales_stage_of(l.ws, 'booked');
    if to_ is not null then
      update public.coach_leads
         set stage = to_, kind = 'booked', stage_at = now(), back_on = null, lost_reason = '', lost_note = '',
             noshow = false, closer = coalesce(closer, case when role in ('closer', 'both') then me end)
       where id = l.id;
      perform public.sales_event(l.id, l.ws, 'stage', jsonb_build_object('from', l.stage, 'to', to_, 'fk', l.kind,
        'tk', 'booked'));
    end if;
  end if;
  if p_by = 'lead' then
    update public.coach_leads set last_at = now(), last_dir = 'them',
           last_line = left('Booked: ' || (t ->> 'n'), 140) where id = l.id;
  end if;
  -- confirm it the day before, when there is a day before
  if day_ > (now() at time zone tz)::date then
    insert into public.coach_lead_tasks (lead_id, ws, what, due, who, created_by)
      values (l.id, l.ws, 'Confirm tomorrow''s call', day_ - 1, coalesce(l.setter, closer_), me);
  end if;
  return id_;
end;
$$;
revoke all on function public.sales_call_make(public.coach_leads, jsonb, timestamptz, text, jsonb, text, text, text)
  from public, anon, authenticated;

-- Someone in the team books a call for a lead. They may book outside the hours on show (p.any), since they
-- have spoken to the person, but never on top of another call.
create function public.sales_call_book(p_lead uuid, p jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  t jsonb;
  at_ timestamptz;
  link_ text := case when coalesce(p ->> 'link', '') ~ '^https://[^\s<>"]{4,250}$' then p ->> 'link' end;
begin
  select * into l from public.coach_leads x where x.id = p_lead for update;
  if l.id is null or l.merged_into is not null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  t := public.sales_call_type(l.ws, p ->> 'type');
  if t is null then raise exception 'no_type'; end if;
  begin
    at_ := (p ->> 'at')::timestamptz;
  exception when others then raise exception 'no_time';
  end;
  if at_ is null or at_ < now() - interval '5 minutes' or at_ > now() + interval '366 days' then
    raise exception 'no_time';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sales:' || l.ws::text, 0));
  if not public.sales_free(l.ws, at_ - make_interval(mins => (t ->> 'before')::int),
       at_ + make_interval(mins => (t ->> 'mins')::int + (t ->> 'after')::int)) then
    raise exception 'taken';
  end if;
  return public.sales_call_make(l, t, at_, 'team', null, l.tz, null, link_);
end;
$$;

-- what moving a call does, whoever moves it
create function public.sales_call_shift(c public.coach_calls, p_at timestamptz, p_by text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  tz text := public.sales_tz(public.sales_settings(c.ws) #>> '{calls,tz}');
  was date := (c.starts_at at time zone tz)::date;
  day_ date := (p_at at time zone tz)::date;
begin
  update public.coach_calls set starts_at = p_at, moved_at = now() where id = c.id;
  perform public.sales_event(c.lead_id, c.ws, 'call_moved', jsonb_build_object('call', c.id, 'n', c.body ->> 'n',
    'at', p_at, 'was', c.starts_at, 'by', p_by));
  -- the task to confirm it follows the call
  delete from public.coach_lead_tasks t
   where t.lead_id = c.lead_id and t.done_at is null and t.what = 'Confirm tomorrow''s call' and t.due = was - 1;
  if day_ > (now() at time zone tz)::date then
    insert into public.coach_lead_tasks (lead_id, ws, what, due, who, created_by)
      values (c.lead_id, c.ws, 'Confirm tomorrow''s call', day_ - 1, coalesce(c.setter, c.closer, c.ws),
              (select auth.uid()));
  end if;
  if p_by = 'lead' then
    update public.coach_leads set last_at = now(), last_dir = 'them', last_line = 'Moved their call'
     where id = c.lead_id;
  end if;
end;
$$;
revoke all on function public.sales_call_shift(public.coach_calls, timestamptz, text) from public, anon, authenticated;

create function public.sales_call_move(p_id uuid, p_at timestamptz) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  l public.coach_leads;
begin
  select * into c from public.coach_calls x where x.id = p_id for update;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if c.cancelled_at is not null or c.outcome is not null then raise exception 'closed'; end if;
  if p_at is null or p_at < now() - interval '5 minutes' or p_at > now() + interval '366 days' then
    raise exception 'no_time';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sales:' || c.ws::text, 0));
  if not public.sales_free(c.ws, p_at - make_interval(mins => coalesce((c.body ->> 'before')::int, 0)),
       p_at + make_interval(mins => c.mins + coalesce((c.body ->> 'after')::int, 0)), c.id) then
    raise exception 'taken';
  end if;
  perform public.sales_call_shift(c, p_at, 'team');
end;
$$;

-- what calling a call off does, whoever does it: the lead goes back to being worked unless another call stands
create function public.sales_call_drop(c public.coach_calls, p_by text, p_why text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  tz text := public.sales_tz(public.sales_settings(c.ws) #>> '{calls,tz}');
  l public.coach_leads;
  to_ text;
begin
  update public.coach_calls set cancelled_at = now(), cancelled_by = p_by where id = c.id;
  perform public.sales_event(c.lead_id, c.ws, 'call_off', jsonb_strip_nulls(jsonb_build_object('call', c.id,
    'n', c.body ->> 'n', 'at', c.starts_at, 'by', p_by, 'why', nullif(left(btrim(coalesce(p_why, '')), 120), ''))));
  delete from public.coach_lead_tasks t
   where t.lead_id = c.lead_id and t.done_at is null and t.what = 'Confirm tomorrow''s call'
     and t.due = (c.starts_at at time zone tz)::date - 1;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if l.kind = 'booked' and not exists (select 1 from public.coach_calls o where o.lead_id = l.id
       and o.cancelled_at is null and o.outcome is null and o.starts_at > now()) then
    to_ := public.sales_stage_of(l.ws, 'working');
    if to_ is not null then
      update public.coach_leads set stage = to_, kind = 'working', stage_at = now() where id = l.id;
      perform public.sales_event(l.id, l.ws, 'stage', jsonb_build_object('from', l.stage, 'to', to_, 'fk', l.kind,
        'tk', 'working'));
    end if;
  end if;
  if p_by = 'lead' then
    update public.coach_leads set last_at = now(), last_dir = 'them', last_line = 'Cancelled their call'
     where id = c.lead_id;
  end if;
end;
$$;
revoke all on function public.sales_call_drop(public.coach_calls, text, text) from public, anon, authenticated;

create function public.sales_call_cancel(p_id uuid, p_why text default '') returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  l public.coach_leads;
begin
  select * into c from public.coach_calls x where x.id = p_id for update;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if c.cancelled_at is not null or c.outcome is not null then raise exception 'closed'; end if;
  perform public.sales_call_drop(c, 'team', p_why);
end;
$$;

-- How a call went: they showed, or they did not. Showing moves the lead to the first Showed stage; not
-- showing marks them, puts them back to being worked and leaves a task to book again. What was said and what
-- they bought are the call screen's (round 3); this is the one fact the figures need.
create function public.sales_call_outcome(p_id uuid, p_outcome text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.coach_calls;
  l public.coach_leads;
  o_ text := nullif(btrim(coalesce(p_outcome, '')), '');
  was jsonb;
  to_ text;
  k_ text;
  task_ uuid;
begin
  select * into c from public.coach_calls x where x.id = p_id for update;
  select * into l from public.coach_leads x where x.id = c.lead_id for update;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if c.cancelled_at is not null then raise exception 'closed'; end if;
  if o_ is not null and o_ not in ('showed', 'no_show') then raise exception 'bad_outcome'; end if;
  if c.starts_at > now() + interval '15 minutes' and o_ is not null then raise exception 'too_soon'; end if;
  if c.outcome is not distinct from o_ then return; end if;
  was := c.body -> 'was';

  -- Taken back (a mis-tap): the lead goes back to where the outcome found them, unless they have been
  -- moved since, and the task a no show made goes with it.
  if o_ is null then
    update public.coach_calls set outcome = null, outcome_at = null, body = body - 'was' where id = c.id;
    perform public.sales_event(l.id, l.ws, 'call_went', jsonb_strip_nulls(jsonb_build_object('call', c.id,
      'n', c.body ->> 'n', 'at', c.starts_at)));
    if was is null then return; end if;
    if was ->> 'task' is not null then
      delete from public.coach_lead_tasks t where t.id = (was ->> 'task')::uuid and t.done_at is null;
    end if;
    if was ->> 'to' is not null and l.stage = was ->> 'to' and exists (
         select 1 from jsonb_array_elements(public.sales_stages(l.ws)) x where x ->> 'k' = was ->> 'stage') then
      update public.coach_leads set stage = was ->> 'stage', kind = was ->> 'kind', stage_at = now(),
             noshow = coalesce((was ->> 'noshow')::boolean, false)
       where id = l.id;
      perform public.sales_event(l.id, l.ws, 'stage', jsonb_build_object('from', l.stage, 'to', was ->> 'stage',
        'fk', l.kind, 'tk', was ->> 'kind'));
    else
      update public.coach_leads set noshow = coalesce((was ->> 'noshow')::boolean, false) where id = l.id;
    end if;
    return;
  end if;

  update public.coach_calls set outcome = o_, outcome_at = now() where id = c.id;
  perform public.sales_event(l.id, l.ws, 'call_went', jsonb_build_object('call', c.id,
    'n', c.body ->> 'n', 'at', c.starts_at, 'outcome', o_));
  -- the call has been: a reminder to confirm it that nobody ticked has nothing left to ask
  delete from public.coach_lead_tasks t
   where t.lead_id = c.lead_id and t.done_at is null and t.what = 'Confirm tomorrow''s call'
     and t.due <= (c.starts_at at time zone public.sales_tz(public.sales_settings(c.ws) #>> '{calls,tz}'))::date;
  -- how the lead stood before the first outcome, kept with the call so taking it back can put them there
  if was is null then
    was := jsonb_build_object('stage', l.stage, 'kind', l.kind, 'noshow', l.noshow);
  end if;
  if l.kind <> 'booked' then
    if o_ = 'no_show' then update public.coach_leads set noshow = true where id = l.id; end if;
    update public.coach_calls set body = body || jsonb_build_object('was', was) where id = c.id;
    return;
  end if;
  k_ := case o_ when 'showed' then 'showed' else 'working' end;
  to_ := public.sales_stage_of(l.ws, k_);
  if to_ is not null then
    update public.coach_leads set stage = to_, kind = k_, stage_at = now(), noshow = (o_ = 'no_show')
     where id = l.id;
    perform public.sales_event(l.id, l.ws, 'stage', jsonb_build_object('from', l.stage, 'to', to_, 'fk', l.kind, 'tk', k_));
    was := was || jsonb_build_object('to', to_);
  end if;
  if o_ = 'no_show' then
    insert into public.coach_lead_tasks (lead_id, ws, what, due, who, created_by)
      values (l.id, l.ws, 'They missed the call: book another', (now() at time zone
        public.sales_tz(public.sales_settings(l.ws) #>> '{calls,tz}'))::date, coalesce(l.setter, c.closer, l.ws), me)
      returning id into task_;
    was := was || jsonb_build_object('task', task_);
  end if;
  update public.coach_calls set body = body || jsonb_build_object('was', was) where id = c.id;
end;
$$;

-- What someone in the team needs to hand out a link: whether Ember's owner has switched the lead's pages on,
-- whether this workspace has, and the address of the owner's page.
create function public.sales_pub_state(p_ws uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.sales_role(p_ws) is null then raise exception 'not_allowed'; end if;
  return jsonb_build_object('live', public.sales_pub_live(), 'on', public.sales_pub_on(p_ws),
    'slug', (select g.slug from public.coach_pages g where g.coach_id = p_ws));
end;
$$;

-- The lead's own link to a call the team booked for them: made when asked for, and a new one stops the old.
create function public.sales_call_key(p_id uuid) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  l public.coach_leads;
  k text := encode(extensions.gen_random_bytes(18), 'hex');
begin
  select * into c from public.coach_calls x where x.id = p_id for update;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  update public.coach_calls set key_hash = encode(sha256(convert_to(k, 'UTF8')), 'hex') where id = c.id;
  return k;
end;
$$;

-- ---------- forms for a lead ----------
-- A form made safe: a title, a line of introduction, up to eight sections of up to twenty questions in all.
-- A question is text, long text, a number, yes or no, or one of a list. A health screening is refused.
create function public.sales_form_clean(p jsonb) returns jsonb
  language plpgsql immutable security definer set search_path = ''
as $$
declare
  secs jsonb := '[]'::jsonb;
  s jsonb;
  q jsonb;
  qs jsonb;
  n int := 0;
  ids text[] := '{}';
begin
  if jsonb_typeof(p) <> 'object' or coalesce(p ->> 'kind', '') = 'screen' then return null; end if;
  if jsonb_typeof(p -> 'secs') <> 'array' then return null; end if;
  for s in select x from jsonb_array_elements(p -> 'secs') x limit 8 loop
    qs := '[]'::jsonb;
    continue when jsonb_typeof(s -> 'qs') <> 'array';
    for q in select x from jsonb_array_elements(s -> 'qs') x loop
      exit when n >= 20;
      continue when coalesce(q ->> 'id', '') !~ '^[a-z0-9_-]{1,16}$' or (q ->> 'id') = any(ids)
        or btrim(coalesce(q ->> 'q', '')) = '';
      ids := array_append(ids, q ->> 'id');
      n := n + 1;
      qs := qs || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'id', q ->> 'id', 'q', left(btrim(q ->> 'q'), 200),
        'k', case when q ->> 'k' in ('text', 'long', 'num', 'yn', 'pick') then q ->> 'k' else 'text' end,
        'r', case when q ->> 'r' = 'true' then true end,
        'o', case when q ->> 'k' = 'pick' and jsonb_typeof(q -> 'o') = 'array' then
               (select jsonb_agg(left(btrim(o), 60)) from (select o from jsonb_array_elements_text(q -> 'o') o
                  where btrim(o) <> '' limit 8) z) end)));
    end loop;
    if jsonb_array_length(qs) > 0 then
      secs := secs || jsonb_build_array(jsonb_build_object('t', left(btrim(coalesce(s ->> 't', '')), 60), 'qs', qs));
    end if;
  end loop;
  if n = 0 then return null; end if;
  return jsonb_build_object('title', left(coalesce(nullif(btrim(p ->> 'title'), ''), 'A few questions'), 60),
    'intro', left(btrim(coalesce(p ->> 'intro', '')), 400), 'fid', left(coalesce(p ->> 'fid', ''), 24), 'secs', secs);
end;
$$;
revoke all on function public.sales_form_clean(jsonb) from public, anon, authenticated;

-- Answers kept only for the questions that were asked, each cut to what its kind allows.
create function public.sales_answers_clean(p_qs jsonb, p jsonb) returns jsonb
  language sql immutable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(q ->> 'id', a), '{}'::jsonb)
  from jsonb_array_elements(coalesce(p_qs, '[]'::jsonb)) q,
  lateral (select case q ->> 'k'
      when 'num' then case when coalesce(p ->> (q ->> 'id'), '') ~ '^-?\d{1,7}(\.\d{1,2})?$' then p ->> (q ->> 'id') end
      when 'yn' then case when p ->> (q ->> 'id') in ('yes', 'no') then p ->> (q ->> 'id') end
      when 'pick' then (select o from jsonb_array_elements_text(q -> 'o') o where o = p ->> (q ->> 'id') limit 1)
      when 'long' then nullif(left(btrim(coalesce(p ->> (q ->> 'id'), '')), 1200), '')
      else nullif(left(btrim(coalesce(p ->> (q ->> 'id'), '')), 300), '') end as a) v
  where jsonb_typeof(p) = 'object' and a is not null;
$$;
revoke all on function public.sales_answers_clean(jsonb, jsonb) from public, anon, authenticated;

-- every question of a cleaned form, as one list
create function public.sales_form_qs(p_form jsonb) returns jsonb
  language sql immutable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(q), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p_form -> 'secs', '[]'::jsonb)) s, jsonb_array_elements(s -> 'qs') q;
$$;
revoke all on function public.sales_form_qs(jsonb) from public, anon, authenticated;

-- Send a form to a lead: it is kept as asked, and the key of its private link is given back once.
create function public.sales_form_send(p_lead uuid, p_form jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  f jsonb := public.sales_form_clean(p_form);
  k text := encode(extensions.gen_random_bytes(18), 'hex');
  id_ uuid;
begin
  select * into l from public.coach_leads x where x.id = p_lead;
  if l.id is null or l.merged_into is not null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if coalesce(p_form ->> 'kind', '') = 'screen' then raise exception 'no_screening'; end if;
  if f is null then raise exception 'bad_form'; end if;
  if (select count(*) from public.coach_lead_forms x where x.lead_id = l.id and x.answered_at is null) >= 5 then
    raise exception 'too_many';
  end if;
  insert into public.coach_lead_forms (lead_id, ws, form, key_hash, created_by)
    values (l.id, l.ws, f, encode(sha256(convert_to(k, 'UTF8')), 'hex'), (select auth.uid()))
    returning id into id_;
  perform public.sales_event(l.id, l.ws, 'form_sent', jsonb_build_object('form', id_, 'title', f ->> 'title'));
  return jsonb_build_object('id', id_, 'key', k);
end;
$$;

-- the forms of one lead, or every answered form of a workspace (for the table of answers and its CSV)
create function public.sales_forms(p_ws uuid, p_lead uuid default null) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.sales_role(p_ws) is null then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'lead', f.lead_id,
             'name', btrim(l.first || ' ' || l.last), 'form', f.form, 'at', f.created_at, 'openedAt', f.opened_at,
             'answeredAt', f.answered_at, 'answers', f.answers) order by f.created_at desc)
           from public.coach_lead_forms f join public.coach_leads l on l.id = f.lead_id
          where f.ws = p_ws and l.merged_into is null and public.sales_sees(l)
            and (p_lead is null and f.answered_at is not null or f.lead_id = p_lead)), '[]'::jsonb);
end;
$$;

-- take back a form not yet answered: its link stops opening
create function public.sales_form_drop(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  f public.coach_lead_forms;
  l public.coach_leads;
begin
  select * into f from public.coach_lead_forms x where x.id = p_id;
  select * into l from public.coach_leads x where x.id = f.lead_id;
  if f.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if f.answered_at is not null then raise exception 'closed'; end if;
  delete from public.coach_lead_forms where id = f.id;
end;
$$;

-- ---------- the lead's own side: no account ----------
-- Are the public pages on for this workspace? Ember's owner switches them on for everyone, and each coach
-- for themselves.
create function public.sales_pub_on(p_ws uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select (e.value)::text = 'true' from public.ember_settings e where e.key = 'sales_public'), false)
     and coalesce(public.sales_settings(p_ws) #>> '{pub,on}', '') = 'true';
$$;
revoke all on function public.sales_pub_on(uuid) from public, anon, authenticated;

-- only Ember's switch: a private link the team handed out works whatever the coach's own page says
create function public.sales_pub_live() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select (e.value)::text = 'true' from public.ember_settings e where e.key = 'sales_public'), false);
$$;
revoke all on function public.sales_pub_live() from public, anon, authenticated;

-- the qualifying questions a page asks, by their ids, from the workspace's own list (body.qual)
create function public.sales_pub_qs(p_ws uuid, p_ids jsonb) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(public.sales_form_qs(public.sales_form_clean(jsonb_build_object('secs', jsonb_build_array(
    jsonb_build_object('qs', coalesce((select jsonb_agg(q order by i)
       from jsonb_array_elements_text(case when jsonb_typeof(p_ids) = 'array' then p_ids else '[]'::jsonb end)
              with ordinality as w(id, i)
       join jsonb_array_elements(case when jsonb_typeof(public.sales_settings(p_ws) -> 'qual') = 'array'
              then public.sales_settings(p_ws) -> 'qual' else '[]'::jsonb end) q on q ->> 'id' = w.id), '[]'::jsonb)))))),
    '[]'::jsonb);
$$;
revoke all on function public.sales_pub_qs(uuid, jsonb) from public, anon, authenticated;

-- What a visitor is shown before anything is asked: who the coach is, the kinds of call on offer and
-- whether the enquiry form is open. Nothing else about the workspace.
create function public.sales_pub_page(p_slug text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  pg public.coach_pages;
  st jsonb;
begin
  select * into pg from public.coach_pages p where p.slug = lower(btrim(coalesce(p_slug, '')));
  if pg.coach_id is null then return jsonb_build_object('error', 'not_found'); end if;
  if not public.sales_pub_on(pg.coach_id) then return jsonb_build_object('error', 'off', 'name', pg.name); end if;
  st := public.sales_settings(pg.coach_id);
  return jsonb_build_object(
    'name', pg.name, 'photo', pg.photo, 'tz', public.sales_tz(st #>> '{calls,tz}'),
    'intro', left(coalesce(st #>> '{pub,intro}', ''), 400),
    'types', coalesce((select jsonb_agg(jsonb_build_object('id', t ->> 'id', 'n', t ->> 'n', 'mins', (t ->> 'mins')::int,
                 'where', t ->> 'where', 'ahead', (t ->> 'ahead')::int,
                 'qs', public.sales_pub_qs(pg.coach_id, t -> 'qs')) order by i)
               from jsonb_array_elements(case when jsonb_typeof(st #> '{calls,types}') = 'array'
                      then st #> '{calls,types}' else '[]'::jsonb end) with ordinality as w(x, i),
               lateral (select public.sales_call_type(pg.coach_id, x ->> 'id') as t) z
              where t is not null and (t ->> 'pub')::boolean), '[]'::jsonb),
    'enquiry', case when coalesce(st #>> '{pub,form}', '') = 'true'
                 then jsonb_build_object('qs', public.sales_pub_qs(pg.coach_id, st #> '{pub,qs}')) end);
end;
$$;

create function public.sales_pub_times(p_slug text, p_type text, p_from date, p_to date) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  ws_ uuid := (select p.coach_id from public.coach_pages p where p.slug = lower(btrim(coalesce(p_slug, ''))));
  t jsonb;
begin
  if ws_ is null or not public.sales_pub_on(ws_) then return '[]'::jsonb; end if;
  t := public.sales_call_type(ws_, p_type);
  if t is null or not (t ->> 'pub')::boolean then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(s order by s)
                     from public.sales_open_times(ws_, p_type, p_from, least(p_to, p_from + 31)) s), '[]'::jsonb);
end;
$$;

-- count one use of a public page, and say whether the hour's limit is reached
create function public.sales_pub_hit(p_ws uuid, p_what text, p_max int) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  n_ int;
begin
  insert into public.coach_sales_hits (ws, hour, what, n) values (p_ws, date_trunc('hour', now()), p_what, 1)
    on conflict (ws, hour, what) do update set n = public.coach_sales_hits.n + 1
    returning n into n_;
  delete from public.coach_sales_hits h where h.hour < now() - interval '2 days';
  return n_ <= p_max;
end;
$$;
revoke all on function public.sales_pub_hit(uuid, text, int) from public, anon, authenticated;

-- The person a public form is about: the lead already known by that email, phone or Instagram name, else a
-- new one. The visitor is never told which. What they typed fills only what was empty.
create function public.sales_pub_lead(p_ws uuid, p jsonb, p_src text, p_what text) returns public.coach_leads
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  first_ text := left(btrim(coalesce(p ->> 'first', '')), 40);
  last_ text := left(btrim(coalesce(p ->> 'last', '')), 40);
  email_ text := lower(left(btrim(coalesce(p ->> 'email', '')), 120));
  phone_ text := left(btrim(coalesce(p ->> 'phone', '')), 24);
  ig_ text := left(btrim(coalesce(p ->> 'ig', '')), 40);
  tag_ text := left(regexp_replace(coalesce(p ->> 'tag', ''), '[^A-Za-z0-9_.-]', '', 'g'), 40);
  consent_ jsonb := jsonb_build_object('at', now(), 'what', p_what, 'v', left(coalesce(p ->> 'cv', ''), 16),
                      'news', coalesce(p ->> 'news', '') = 'true');
  same uuid;
begin
  if first_ = '' then raise exception 'no_name'; end if;
  if email_ !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'no_email'; end if;
  same := public.sales_same(p_ws, email_, phone_, ig_);
  if same is not null then
    update public.coach_leads
       set phone = case when phone = '' then phone_ else phone end,
           ig = case when ig = '' then ig_ else ig end,
           last = case when last = '' then last_ else last end,
           tz = case when tz = '' then left(coalesce(p ->> 'tz', ''), 40) else tz end,
           consent = consent || jsonb_build_object(p_what, consent_)
     where id = same returning * into l;
    return l;
  end if;
  insert into public.coach_leads (ws, first, last, email, phone, ig, tz, src, src_tag, stage, kind, consent)
    values (p_ws, first_, last_, email_, phone_, ig_, left(coalesce(p ->> 'tz', ''), 40), p_src, tag_,
      public.sales_stage_of(p_ws, 'new'), 'new', jsonb_build_object(p_what, consent_))
    returning * into l;
  perform public.sales_event(l.id, l.ws, 'created', jsonb_build_object('how', p_what, 'src', p_src));
  return l;
end;
$$;
revoke all on function public.sales_pub_lead(uuid, jsonb, text, text) from public, anon, authenticated;

-- A visitor books a call. Their details come first, then the time; they must tick the consent line; the
-- time must be one of the open ones at the moment of booking. They are given the key of their own link.
create function public.sales_pub_book(p_slug text, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  ws_ uuid := (select g.coach_id from public.coach_pages g where g.slug = lower(btrim(coalesce(p_slug, ''))));
  t jsonb;
  at_ timestamptz;
  l public.coach_leads;
  qs jsonb;
  ans jsonb;
  k text := encode(extensions.gen_random_bytes(18), 'hex');
  tz text;
  id_ uuid;
begin
  if ws_ is null or not public.sales_pub_on(ws_) then return jsonb_build_object('error', 'off'); end if;
  -- a field no person fills: something that does is told nothing went wrong
  if coalesce(p ->> 'site', '') <> '' then return jsonb_build_object('ok', true); end if;
  if coalesce(p ->> 'agree', '') <> 'true' then return jsonb_build_object('error', 'no_consent'); end if;
  t := public.sales_call_type(ws_, p ->> 'type');
  if t is null or not (t ->> 'pub')::boolean then return jsonb_build_object('error', 'no_type'); end if;
  begin
    at_ := (p ->> 'at')::timestamptz;
  exception when others then return jsonb_build_object('error', 'no_time');
  end;
  if at_ is null then return jsonb_build_object('error', 'no_time'); end if;
  if not public.sales_pub_hit(ws_, 'book', 30) then return jsonb_build_object('error', 'busy'); end if;
  tz := public.sales_tz(public.sales_settings(ws_) #>> '{calls,tz}');
  perform pg_advisory_xact_lock(hashtextextended('sales:' || ws_::text, 0));
  if not exists (select 1 from public.sales_open_times(ws_, t ->> 'id', (at_ at time zone tz)::date,
                   (at_ at time zone tz)::date) s where s = at_) then
    return jsonb_build_object('error', 'taken');
  end if;
  qs := public.sales_pub_qs(ws_, t -> 'qs');
  ans := public.sales_answers_clean(qs, p -> 'answers');
  if exists (select 1 from jsonb_array_elements(qs) q where (q ->> 'r')::boolean and not ans ? (q ->> 'id')) then
    return jsonb_build_object('error', 'answers');
  end if;
  begin
    l := public.sales_pub_lead(ws_, p, 'book', 'book');
  exception when others then
    return jsonb_build_object('error', case when sqlerrm in ('no_name', 'no_email') then sqlerrm else 'details' end);
  end;
  -- one person holds two calls to come at most
  if (select count(*) from public.coach_calls c where c.lead_id = l.id and c.cancelled_at is null
        and c.outcome is null and c.starts_at > now()) >= 2 then
    return jsonb_build_object('error', 'has_call');
  end if;
  if ans <> '{}'::jsonb then update public.coach_leads set qual = qual || ans where id = l.id; end if;
  select * into l from public.coach_leads x where x.id = l.id;
  id_ := public.sales_call_make(l, t, at_, 'lead', ans, p ->> 'tz', encode(sha256(convert_to(k, 'UTF8')), 'hex'));
  return jsonb_build_object('ok', true, 'key', k, 'at', at_, 'mins', (t ->> 'mins')::int, 'n', t ->> 'n');
end;
$$;

-- the call a private link opens: what its holder needs and no more
create function public.sales_pub_call(p_key text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coach_calls;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into c from public.coach_calls x
   where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if c.id is null then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('n', coalesce(c.body ->> 'n', 'Call'), 'at', c.starts_at, 'mins', c.mins,
    'where', coalesce(c.body ->> 'where', ''), 'link', coalesce(c.body ->> 'link', ''),
    'cancelled', c.cancelled_at is not null, 'done', c.outcome is not null or c.starts_at + make_interval(mins => c.mins) < now(),
    'type', c.type,
    'coach', (select g.name from public.coach_pages g where g.coach_id = c.ws),
    'photo', (select g.photo from public.coach_pages g where g.coach_id = c.ws),
    'tz', public.sales_tz(public.sales_settings(c.ws) #>> '{calls,tz}'),
    'first', (select l.first from public.coach_leads l where l.id = c.lead_id));
end;
$$;

-- the open times its holder may move the call to
create function public.sales_pub_call_times(p_key text, p_from date, p_to date) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coach_calls;
begin
  if not public.sales_pub_live() then return '[]'::jsonb; end if;
  select * into c from public.coach_calls x
   where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if c.id is null or c.cancelled_at is not null or c.outcome is not null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(s order by s)
                     from public.sales_open_times(c.ws, c.type, p_from, least(p_to, p_from + 31), c.id) s), '[]'::jsonb);
end;
$$;

create function public.sales_pub_move(p_key text, p_at timestamptz) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  tz text;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into c from public.coach_calls x
   where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') for update;
  if c.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if c.cancelled_at is not null or c.outcome is not null or c.starts_at < now() then
    return jsonb_build_object('error', 'closed');
  end if;
  if not public.sales_pub_hit(c.ws, 'book', 30) then return jsonb_build_object('error', 'busy'); end if;
  tz := public.sales_tz(public.sales_settings(c.ws) #>> '{calls,tz}');
  perform pg_advisory_xact_lock(hashtextextended('sales:' || c.ws::text, 0));
  if p_at is null or not exists (select 1 from public.sales_open_times(c.ws, c.type, (p_at at time zone tz)::date,
                   (p_at at time zone tz)::date, c.id) s where s = p_at) then
    return jsonb_build_object('error', 'taken');
  end if;
  perform public.sales_call_shift(c, p_at, 'lead');
  return jsonb_build_object('ok', true, 'at', p_at);
end;
$$;

create function public.sales_pub_cancel(p_key text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into c from public.coach_calls x
   where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') for update;
  if c.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if c.cancelled_at is not null then return jsonb_build_object('ok', true); end if;
  if c.outcome is not null or c.starts_at < now() then return jsonb_build_object('error', 'closed'); end if;
  perform public.sales_call_drop(c, 'lead', '');
  return jsonb_build_object('ok', true);
end;
$$;

-- A visitor asks about coaching without booking: they become a lead, new and waiting for an answer.
create function public.sales_pub_enquire(p_slug text, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  ws_ uuid := (select g.coach_id from public.coach_pages g where g.slug = lower(btrim(coalesce(p_slug, ''))));
  st jsonb;
  l public.coach_leads;
  qs jsonb;
  ans jsonb;
  note_ text := left(btrim(coalesce(p ->> 'note', '')), 800);
begin
  if ws_ is null or not public.sales_pub_on(ws_) then return jsonb_build_object('error', 'off'); end if;
  st := public.sales_settings(ws_);
  if coalesce(st #>> '{pub,form}', '') <> 'true' then return jsonb_build_object('error', 'off'); end if;
  if coalesce(p ->> 'site', '') <> '' then return jsonb_build_object('ok', true); end if;
  if coalesce(p ->> 'agree', '') <> 'true' then return jsonb_build_object('error', 'no_consent'); end if;
  if not public.sales_pub_hit(ws_, 'enquire', 30) then return jsonb_build_object('error', 'busy'); end if;
  qs := public.sales_pub_qs(ws_, st #> '{pub,qs}');
  ans := public.sales_answers_clean(qs, p -> 'answers');
  if exists (select 1 from jsonb_array_elements(qs) q where (q ->> 'r')::boolean and not ans ? (q ->> 'id')) then
    return jsonb_build_object('error', 'answers');
  end if;
  begin
    l := public.sales_pub_lead(ws_, p, 'form', 'enquire');
  exception when others then
    return jsonb_build_object('error', case when sqlerrm in ('no_name', 'no_email') then sqlerrm else 'details' end);
  end;
  update public.coach_leads
     set qual = qual || ans, last_at = now(), last_dir = 'them',
         last_line = left(coalesce(nullif(note_, ''), 'Asked about coaching'), 140)
   where id = l.id;
  perform public.sales_event(l.id, l.ws, 'enquiry', jsonb_strip_nulls(jsonb_build_object('t', nullif(note_, ''),
    'answers', case when ans <> '{}'::jsonb then ans end)));
  return jsonb_build_object('ok', true);
end;
$$;

-- the form a private link opens
create function public.sales_pub_form(p_key text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  f public.coach_lead_forms;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into f from public.coach_lead_forms x
   where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if f.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if f.opened_at is null then update public.coach_lead_forms set opened_at = now() where id = f.id; end if;
  return jsonb_build_object('form', f.form, 'done', f.answered_at is not null,
    'coach', (select g.name from public.coach_pages g where g.coach_id = f.ws),
    'photo', (select g.photo from public.coach_pages g where g.coach_id = f.ws),
    'first', (select l.first from public.coach_leads l where l.id = f.lead_id));
end;
$$;

-- its answers, once
create function public.sales_pub_form_answer(p_key text, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  f public.coach_lead_forms;
  qs jsonb;
  ans jsonb;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into f from public.coach_lead_forms x
   where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') for update;
  if f.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if f.answered_at is not null then return jsonb_build_object('error', 'closed'); end if;
  if coalesce(p ->> 'agree', '') <> 'true' then return jsonb_build_object('error', 'no_consent'); end if;
  qs := public.sales_form_qs(f.form);
  ans := public.sales_answers_clean(qs, p -> 'answers');
  if exists (select 1 from jsonb_array_elements(qs) q where (q ->> 'r')::boolean and not ans ? (q ->> 'id')) then
    return jsonb_build_object('error', 'answers');
  end if;
  update public.coach_lead_forms set answers = ans, answered_at = now() where id = f.id;
  update public.coach_leads
     set last_at = now(), last_dir = 'them', last_line = left('Answered: ' || (f.form ->> 'title'), 140),
         consent = consent || jsonb_build_object('form', jsonb_build_object('at', now(), 'what', 'form',
                     'v', left(coalesce(p ->> 'cv', ''), 16)))
   where id = f.lead_id;
  perform public.sales_event(f.lead_id, f.ws, 'form_in', jsonb_build_object('form', f.id, 'title', f.form ->> 'title'));
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- who may call what ----------
revoke all on function public.sales_calls(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.sales_times(uuid, text, date, date, uuid) from public, anon;
revoke all on function public.sales_call_book(uuid, jsonb) from public, anon;
revoke all on function public.sales_call_move(uuid, timestamptz) from public, anon;
revoke all on function public.sales_call_cancel(uuid, text) from public, anon;
revoke all on function public.sales_call_key(uuid) from public, anon;
revoke all on function public.sales_call_outcome(uuid, text) from public, anon;
revoke all on function public.sales_pub_state(uuid) from public, anon;
revoke all on function public.sales_form_send(uuid, jsonb) from public, anon;
revoke all on function public.sales_forms(uuid, uuid) from public, anon;
revoke all on function public.sales_form_drop(uuid) from public, anon;
grant execute on function public.sales_calls(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.sales_times(uuid, text, date, date, uuid) to authenticated;
grant execute on function public.sales_call_book(uuid, jsonb) to authenticated;
grant execute on function public.sales_call_move(uuid, timestamptz) to authenticated;
grant execute on function public.sales_call_cancel(uuid, text) to authenticated;
grant execute on function public.sales_call_key(uuid) to authenticated;
grant execute on function public.sales_call_outcome(uuid, text) to authenticated;
grant execute on function public.sales_pub_state(uuid) to authenticated;
grant execute on function public.sales_form_send(uuid, jsonb) to authenticated;
grant execute on function public.sales_forms(uuid, uuid) to authenticated;
grant execute on function public.sales_form_drop(uuid) to authenticated;

-- the lead's side is open to someone signed out, and to someone signed in who follows the same link
revoke all on function public.sales_pub_page(text) from public;
revoke all on function public.sales_pub_times(text, text, date, date) from public;
revoke all on function public.sales_pub_book(text, jsonb) from public;
revoke all on function public.sales_pub_call(text) from public;
revoke all on function public.sales_pub_call_times(text, date, date) from public;
revoke all on function public.sales_pub_move(text, timestamptz) from public;
revoke all on function public.sales_pub_cancel(text) from public;
revoke all on function public.sales_pub_enquire(text, jsonb) from public;
revoke all on function public.sales_pub_form(text) from public;
revoke all on function public.sales_pub_form_answer(text, jsonb) from public;
grant execute on function public.sales_pub_page(text) to anon, authenticated;
grant execute on function public.sales_pub_times(text, text, date, date) to anon, authenticated;
grant execute on function public.sales_pub_book(text, jsonb) to anon, authenticated;
grant execute on function public.sales_pub_call(text) to anon, authenticated;
grant execute on function public.sales_pub_call_times(text, date, date) to anon, authenticated;
grant execute on function public.sales_pub_move(text, timestamptz) to anon, authenticated;
grant execute on function public.sales_pub_cancel(text) to anon, authenticated;
grant execute on function public.sales_pub_enquire(text, jsonb) to anon, authenticated;
grant execute on function public.sales_pub_form(text) to anon, authenticated;
grant execute on function public.sales_pub_form_answer(text, jsonb) to anon, authenticated;
