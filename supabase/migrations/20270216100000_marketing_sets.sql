-- Marketing round 2 (B2): three fixed follow-up sets.
--
-- A set is up to five emails a coach wrote, sent one after another to one person after one thing happened:
-- a download (`download`), an enquiry (`enquiry`) or the day a "not now" lead said to come back (`notnow`).
-- There is no builder, no branch and no "if opened": a set is a list, a gap in days before each email, the
-- weekdays and the time it may go.
--
-- An email of a set is a row of email_campaigns (set_k, step, gap), so it is written in the campaign editor,
-- tested by mkt_campaign_test, laid out by the same file and logged in email_sends. It is never sent as a
-- campaign: the rule below refuses any state but draft.
--
-- Nothing here can send by itself. Every email goes through email_add as the kind `sequence` (coach stream),
-- so email_marketing, the coach's sender, the consent record, the never-email list, the day's limits, the
-- footer and the unsubscribe link all hold. Nobody reads these tables: everything is a mkt_set_* function.

alter table public.email_campaigns
  add column if not exists set_k text check (set_k is null or set_k in ('download', 'enquiry', 'notnow')),
  add column if not exists step integer check (step is null or step between 1 and 50),
  add column if not exists gap integer not null default 2 check (gap between 0 and 60);
create index if not exists email_campaigns_set on public.email_campaigns (ws, set_k, step) where set_k is not null;

create table public.mkt_sets (
  ws      uuid not null references auth.users on delete cascade,
  k       text not null check (k in ('download', 'enquiry', 'notnow')),
  is_on   boolean not null default false,
  on_at   timestamptz,
  -- the weekdays it may go on (0 is Monday), the time, and the coach's time zone
  days    integer[] not null default '{0,1,2,3,4}' check (cardinality(days) between 1 and 7 and days <@ '{0,1,2,3,4,5,6}'::integer[]),
  tm      time not null default '09:00',
  tz      text not null default 'Europe/Dublin' check (char_length(tz) <= 40),
  primary key (ws, k)
);
alter table public.mkt_sets enable row level security;
revoke all on public.mkt_sets from anon, authenticated;

create table public.mkt_set_runs (
  id         uuid primary key default gen_random_uuid(),
  ws         uuid not null references auth.users on delete cascade,
  k          text not null,
  email      text not null,
  lead_id    uuid references public.coach_leads on delete set null,
  first      text not null default '',
  name       text not null default '',
  started_at timestamptz not null default now(),
  sent       integer not null default 0,
  next_at    timestamptz,
  state      text not null default 'on' check (state in ('on', 'done', 'stopped')),
  -- why it stopped: booked, stage, client, unsub, bounced, off, coach, gone
  why        text,
  ended_at   timestamptz,
  -- a set reaches a person once
  unique (ws, k, email)
);
-- and a person is on one set at a time
create unique index mkt_set_runs_one on public.mkt_set_runs (ws, email) where state = 'on';
create index mkt_set_runs_due on public.mkt_set_runs (next_at) where state = 'on';
create index mkt_set_runs_lead on public.mkt_set_runs (lead_id) where lead_id is not null;
alter table public.mkt_set_runs enable row level security;
revoke all on public.mkt_set_runs from anon, authenticated;

-- An email of a set is never sent or scheduled as a campaign, and while its set is on its words stand: the
-- coach switches the set off to change it. A test (which only writes `tested`) is always allowed.
create function public.mkt_set_email_guard() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.set_k is not null and exists (select 1 from public.mkt_sets s where s.ws = old.ws and s.k = old.set_k and s.is_on)
       and exists (select 1 from auth.users u where u.id = old.ws) then
      raise exception 'locked';
    end if;
    return old;
  end if;
  if new.set_k is distinct from old.set_k then raise exception 'locked'; end if;
  if new.set_k is null then return new; end if;
  if new.state <> 'draft' then raise exception 'locked'; end if;
  if (new.subject, new.preview, new.fallback, new.blocks, new.gap, new.step)
       is distinct from (old.subject, old.preview, old.fallback, old.blocks, old.gap, old.step)
     and exists (select 1 from public.mkt_sets s where s.ws = new.ws and s.k = new.set_k and s.is_on) then
    raise exception 'locked';
  end if;
  return new;
end;
$$;
revoke all on function public.mkt_set_email_guard() from public, anon, authenticated;
create trigger mkt_set_email_guard before update or delete on public.email_campaigns
  for each row execute function public.mkt_set_email_guard();

-- the campaigns list is campaigns: a set's emails are listed with their set
create or replace function public.mkt_campaigns() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  return (select coalesce(jsonb_agg(public.mkt_campaign_json(c) - 'blocks' order by c.created_at desc), '[]'::jsonb)
            from public.email_campaigns c where c.ws = me and c.set_k is null);
end;
$$;

-- When the next email of a set may go: so many days after p_from, at the set's time on the next of its
-- weekdays, in the coach's time zone. Never before p_from.
create function public.mkt_set_when(p_from timestamptz, p_gap integer, p_days integer[], p_tm time, p_tz text)
  returns timestamptz
  language plpgsql stable set search_path = ''
as $$
declare
  tz_ text := case when exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_tz) then p_tz else 'Europe/Dublin' end;
  d date := (p_from at time zone tz_)::date + greatest(coalesce(p_gap, 0), 0);
  t timestamptz;
  i integer := 0;
begin
  loop
    t := (d + p_tm) at time zone tz_;
    exit when i > 14 or (t >= p_from and (extract(isodow from d)::integer - 1) = any (p_days));
    d := d + 1;
    i := i + 1;
  end loop;
  return t;
end;
$$;
revoke all on function public.mkt_set_when(timestamptz, integer, integer[], time, text) from public, anon, authenticated;

-- a prompt left in square brackets, in the subject, the line beside it or any block's words
create function public.mkt_prompt_left(c public.email_campaigns) returns boolean
  language sql immutable set search_path = ''
as $$
  select (c.subject || ' ' || c.preview) ~ '\[[^\]\[]{2,}\]'
      or exists (select 1 from jsonb_array_elements(c.blocks) b, jsonb_each_text(b) kv
                   where kv.key = 'x' and kv.value ~ '\[[^\]\[]{2,}\]');
$$;
revoke all on function public.mkt_prompt_left(public.email_campaigns) from public, anon, authenticated;

-- ---------- what a coach reads ----------
create function public.mkt_sets() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  return (
    select jsonb_agg(jsonb_build_object(
             'k', x.k, 'on', coalesce(s.is_on, false), 'on_at', s.on_at,
             'days', coalesce(to_jsonb(s.days), '[0,1,2,3,4]'::jsonb), 'tm', to_char(coalesce(s.tm, '09:00'::time), 'HH24:MI'),
             'tz', coalesce(s.tz, 'Europe/Dublin'),
             'emails', (select coalesce(jsonb_agg((public.mkt_campaign_json(c) - 'blocks' - 'aud' - 'n')
                                 || jsonb_build_object('gap', c.gap, 'step', c.step,
                                                       'prompt', public.mkt_prompt_left(c)) order by c.step, c.created_at), '[]'::jsonb)
                          from public.email_campaigns c where c.ws = me and c.set_k = x.k),
             'n', (select jsonb_build_object('on', count(*) filter (where r.state = 'on'),
                                             'done', count(*) filter (where r.state = 'done'),
                                             'stopped', count(*) filter (where r.state = 'stopped'))
                     from public.mkt_set_runs r where r.ws = me and r.k = x.k)) order by x.i)
      from (values ('download', 1), ('enquiry', 2), ('notnow', 3)) as x(k, i)
      left join public.mkt_sets s on s.ws = me and s.k = x.k);
end;
$$;

-- an email added to a set, from a starter or blank: five at most, and not while the set is on
create function public.mkt_set_email_add(p_k text, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.email_campaigns;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_k not in ('download', 'enquiry', 'notnow') then raise exception 'bad_set'; end if;
  if exists (select 1 from public.mkt_sets s where s.ws = me and s.k = p_k and s.is_on) then raise exception 'locked'; end if;
  if (select count(*) from public.email_campaigns x where x.ws = me and x.set_k = p_k) >= 5 then raise exception 'too_many'; end if;
  insert into public.email_campaigns (ws, set_k, step, gap, name, subject, preview, blocks)
    values (me, p_k, (select coalesce(max(x.step), 0) + 1 from public.email_campaigns x where x.ws = me and x.set_k = p_k),
            case when coalesce(p ->> 'gap', '') ~ '^[0-9]{1,2}$' then least((p ->> 'gap')::integer, 60) else 2 end,
            left(btrim(coalesce(p ->> 'name', '')), 80),
            left(regexp_replace(coalesce(p ->> 'subject', ''), '[\r\n\t]+', ' ', 'g'), 90),
            left(regexp_replace(coalesce(p ->> 'preview', ''), '[\r\n\t]+', ' ', 'g'), 120),
            case when jsonb_typeof(p -> 'blocks') = 'array' then p -> 'blocks' else '[]'::jsonb end)
    returning * into c;
  return public.mkt_campaign_json(c) || jsonb_build_object('gap', c.gap, 'step', c.step);
end;
$$;

-- the weekdays, the time, the time zone, and the gap before each email ({ gaps: { <id>: days } })
create function public.mkt_set_put(p_k text, p jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  days_ integer[];
  g record;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_k not in ('download', 'enquiry', 'notnow') then raise exception 'bad_set'; end if;
  insert into public.mkt_sets (ws, k) values (me, p_k) on conflict do nothing;
  if exists (select 1 from public.mkt_sets s where s.ws = me and s.k = p_k and s.is_on) then raise exception 'locked'; end if;
  if jsonb_typeof(p -> 'days') = 'array' then
    select array_agg(distinct v::integer order by v::integer) into days_
      from jsonb_array_elements_text(p -> 'days') v where v ~ '^[0-6]$';
    if days_ is null then raise exception 'no_days'; end if;
    update public.mkt_sets s set days = days_ where s.ws = me and s.k = p_k;
  end if;
  if coalesce(p ->> 'tm', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    update public.mkt_sets s set tm = (p ->> 'tm')::time where s.ws = me and s.k = p_k;
  end if;
  if exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p ->> 'tz') then
    update public.mkt_sets s set tz = p ->> 'tz' where s.ws = me and s.k = p_k;
  end if;
  if jsonb_typeof(p -> 'gaps') = 'object' then
    for g in select key, value from jsonb_each_text(p -> 'gaps') loop
      if g.value ~ '^[0-9]{1,2}$' then
        update public.email_campaigns c set gap = least(g.value::integer, 60)
          where c.ws = me and c.set_k = p_k and c.id::text = g.key;
      end if;
    end loop;
  end if;
end;
$$;

-- Switch a set on or off. On is refused, with the reason, while it has no email, an email has no subject or
-- nothing in it, a prompt is left in square brackets, or a test of an email's words as they stand has not
-- gone to the coach. Off stops everyone part-way through, for good: nothing more is sent.
create function public.mkt_set_on(p_k text, p_on boolean) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.email_campaigns;
  n integer := 0;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_k not in ('download', 'enquiry', 'notnow') then raise exception 'bad_set'; end if;
  insert into public.mkt_sets (ws, k) values (me, p_k) on conflict do nothing;
  if not coalesce(p_on, false) then
    update public.mkt_sets s set is_on = false where s.ws = me and s.k = p_k;
    with gone as (
      update public.mkt_set_runs r set state = 'stopped', why = 'off', ended_at = now(), next_at = null
        where r.ws = me and r.k = p_k and r.state = 'on' returning 1)
    select count(*) into n from gone;
    return jsonb_build_object('on', false, 'stopped', n);
  end if;
  for c in select * from public.email_campaigns x where x.ws = me and x.set_k = p_k order by x.step loop
    n := n + 1;
    if btrim(c.subject) = '' or jsonb_array_length(c.blocks) = 0 then return jsonb_build_object('no', 'empty', 'step', n); end if;
    if public.mkt_prompt_left(c) then return jsonb_build_object('no', 'prompt', 'step', n); end if;
    if c.tested is null or c.tested <> public.mkt_version(c) then return jsonb_build_object('no', 'no_test', 'step', n); end if;
  end loop;
  if n = 0 then return jsonb_build_object('no', 'empty', 'step', 0); end if;
  update public.mkt_sets s set is_on = true, on_at = now() where s.ws = me and s.k = p_k and not s.is_on;
  return jsonb_build_object('on', true);
end;
$$;

-- who is on a set, who finished and who stopped and why. A lead's address is the coach's own to see.
create function public.mkt_set_log(p_k text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  return (select coalesce(jsonb_agg(y.j order by y.started_at desc), '[]'::jsonb) from (
    select r.started_at, jsonb_strip_nulls(jsonb_build_object(
             'id', r.id, 'name', r.name, 'email', r.email, 'lead', r.lead_id, 'st', r.state, 'why', r.why,
             'sent', r.sent, 'next', r.next_at, 'at', r.started_at, 'ended', r.ended_at)) as j
      from public.mkt_set_runs r where r.ws = me and r.k = p_k
      order by r.started_at desc limit 2000) y);
end;
$$;

-- the set a lead is on, for their page in Sales: which, how far, and the run to stop. The owner only.
create function public.mkt_set_of_lead(p_lead uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('run', r.id, 'k', r.k, 'sent', r.sent, 'next', r.next_at,
           'of', (select count(*) from public.email_campaigns c where c.ws = r.ws and c.set_k = r.k))
    from public.mkt_set_runs r
    where r.lead_id = p_lead and r.ws = auth.uid() and r.state = 'on'
    limit 1;
$$;

create function public.mkt_set_stop(p_run uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  update public.mkt_set_runs r set state = 'stopped', why = 'coach', ended_at = now(), next_at = null
    where r.id = p_run and r.ws = me and r.state = 'on';
end;
$$;

-- ---------- the clock ----------
-- Why a run must stop for good, or null. Looked at before every email.
create function public.mkt_set_stop_why(r public.mkt_set_runs) returns text
  language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  st text;
begin
  if not exists (select 1 from public.mkt_sets s where s.ws = r.ws and s.k = r.k and s.is_on) then return 'off'; end if;
  st := public.mkt_state(r.ws, r.email);
  if st = 'withdrawn' then return 'unsub'; end if;
  if st <> 'ok' then return 'bounced'; end if;
  if r.lead_id is null then return 'gone'; end if;
  select * into l from public.coach_leads x where x.id = r.lead_id;
  if l.id is null or l.merged_into is not null then return 'gone'; end if;
  if l.link_id is not null then return 'client'; end if;
  if exists (select 1 from public.coach_links k join auth.users u on u.id = k.client_id
               where k.coach_id = r.ws and k.status in ('active', 'paused') and public.email_clean(u.email) = r.email) then
    return 'client';
  end if;
  if exists (select 1 from public.coach_calls c where c.lead_id = l.id and c.booked_at >= r.started_at) then return 'booked'; end if;
  if l.kind in ('booked', 'showed', 'offer', 'won', 'lost') then return 'stage'; end if;
  return null;
end;
$$;
revoke all on function public.mkt_set_stop_why(public.mkt_set_runs) from public, anon, authenticated;

-- Start a run for one lead, if they may be emailed and are on no set now and never had this one.
create function public.mkt_set_start(p_ws uuid, p_k text, p_lead uuid) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  s public.mkt_sets;
  l public.coach_leads;
  e text;
  c public.email_campaigns;
  id_ uuid;
begin
  select * into s from public.mkt_sets x where x.ws = p_ws and x.k = p_k and x.is_on;
  if s.ws is null then return null; end if;
  select * into l from public.coach_leads x where x.id = p_lead and x.ws = p_ws and x.merged_into is null;
  e := public.email_clean(l.email);
  if l.id is null or e is null or l.link_id is not null then return null; end if;
  if public.mkt_state(p_ws, e) <> 'ok' then return null; end if;
  select * into c from public.email_campaigns x where x.ws = p_ws and x.set_k = p_k order by x.step, x.created_at limit 1;
  if c.id is null then return null; end if;
  insert into public.mkt_set_runs (ws, k, email, lead_id, first, name, next_at)
    values (p_ws, p_k, e, l.id, l.first, btrim(l.first || ' ' || l.last),
            public.mkt_set_when(now(), c.gap, s.days, s.tm, s.tz))
    on conflict do nothing
    returning id into id_;
  return id_;
end;
$$;
revoke all on function public.mkt_set_start(uuid, text, uuid) from public, anon, authenticated;

-- Every five minutes: start whoever a set that is on now applies to, then send what is due.
create function public.mkt_set_tick() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  s public.mkt_sets;
  r public.mkt_set_runs;
  c public.email_campaigns;
  nx public.email_campaigns;
  lead_ uuid;
  why_ text;
  a jsonb;
begin
  if to_regclass('public.coach_leads') is null then return; end if;
  for s in select * from public.mkt_sets x where x.is_on order by array_position(array['download', 'enquiry', 'notnow'], x.k) loop
    if s.k = 'notnow' then
      -- the day a "not now" lead said to come back, while they are still "not now"
      for lead_ in select l.id from public.coach_leads l
                     where l.ws = s.ws and l.merged_into is null and l.kind = 'nurture' and l.back_on is not null
                       and l.back_on <= (now() at time zone s.tz)::date and l.back_on >= (s.on_at at time zone s.tz)::date
                       and not exists (select 1 from public.mkt_set_runs r2
                                         where r2.ws = s.ws and r2.email = public.email_clean(l.email)
                                           and (r2.k = s.k or r2.state = 'on'))
                     limit 200
      loop
        perform public.mkt_set_start(s.ws, s.k, lead_);
      end loop;
    else
      -- someone who came in through the page since the set went on: a download for one set, anything else
      -- for the other. The fortnight is how long a ticked box may wait to be confirmed.
      for lead_ in select distinct l.id from public.coach_leads l
                     join public.coach_lead_events e on e.lead_id = l.id and e.kind = 'enquiry'
                     where l.ws = s.ws and l.merged_into is null and l.link_id is null
                       and l.kind in ('new', 'working', 'nurture')
                       and e.at >= s.on_at and e.at > now() - interval '14 days'
                       and (coalesce(e.body ->> 'src', l.src) = 'download') = (s.k = 'download')
                       and not exists (select 1 from public.mkt_set_runs r2
                                         where r2.ws = s.ws and r2.email = public.email_clean(l.email)
                                           and (r2.k = s.k or r2.state = 'on'))
                     limit 200
      loop
        perform public.mkt_set_start(s.ws, s.k, lead_);
      end loop;
    end if;
  end loop;

  for r in select * from public.mkt_set_runs x where x.state = 'on' and x.next_at <= now()
             order by x.next_at limit 300 for update skip locked
  loop
    why_ := public.mkt_set_stop_why(r);
    if why_ is not null then
      update public.mkt_set_runs x set state = 'stopped', why = why_, ended_at = now(), next_at = null where x.id = r.id;
      continue;
    end if;
    select * into c from public.email_campaigns x where x.ws = r.ws and x.set_k = r.k
      order by x.step, x.created_at offset r.sent limit 1;
    if c.id is null then
      update public.mkt_set_runs x set state = 'done', ended_at = now(), next_at = null where x.id = r.id;
      continue;
    end if;
    a := public.email_add(r.ws, 'sequence', r.email, jsonb_build_object('c', c.id, 'first', r.first),
                          jsonb_build_object('c', c.id, 'run', r.id));
    if a ? 'id' then
      insert into public.email_sends (campaign_id, email, k, name, shown, state, queue_id)
        values (c.id, r.email, 'e:' || r.email, r.name, true, 'queued', (a ->> 'id')::bigint)
        on conflict (campaign_id, email) do nothing;
      select * into nx from public.email_campaigns x where x.ws = r.ws and x.set_k = r.k
        order by x.step, x.created_at offset r.sent + 1 limit 1;
      if nx.id is null then
        update public.mkt_set_runs x set sent = r.sent + 1, state = 'done', ended_at = now(), next_at = null where x.id = r.id;
      else
        select * into s from public.mkt_sets x where x.ws = r.ws and x.k = r.k;
        update public.mkt_set_runs x
          set sent = r.sent + 1, next_at = public.mkt_set_when(now(), greatest(nx.gap, 1), s.days, s.tm, s.tz)
          where x.id = r.id;
      end if;
    elsif a ->> 'no' in ('suppressed', 'no_consent', 'bad_address') then
      update public.mkt_set_runs x set state = 'stopped', why = 'bounced', ended_at = now(), next_at = null where x.id = r.id;
    else
      -- email is not on for this coach just now: it waits, and is looked at again in an hour
      update public.mkt_set_runs x set next_at = now() + interval '1 hour' where x.id = r.id;
    end if;
  end loop;
end;
$$;
revoke all on function public.mkt_set_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-sets', '*/5 * * * *', 'select public.mkt_set_tick()');
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'mkt_sets()', 'mkt_set_email_add(text, jsonb)', 'mkt_set_put(text, jsonb)', 'mkt_set_on(text, boolean)',
    'mkt_set_log(text)', 'mkt_set_of_lead(uuid)', 'mkt_set_stop(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
