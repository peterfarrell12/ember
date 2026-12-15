-- Sales (owner's approval, 15 December 2026, of "Sales area: the build plan":
-- https://claude.ai/artifact/Vp5odfLwuf5fdM2dN8Lo8u; round 1 of five).
--
-- Until now a lead was a note inside one coach's saved record (CO.leads, 200 at most), which nobody else
-- could see. Here every lead is a row that a sales team can work:
--
--   coach_sales_settings  one row a workspace: stage names, lost reasons, sources, tags, scripts
--   coach_sales_seats     who else works the workspace (a setter, a closer), each joining with a code
--   coach_leads           one person, one row
--   coach_lead_events     the dated history of every touch, written only by the functions below
--   coach_lead_tasks      the next step with a person
--   coach_calls           a call with a lead (filled from round 2)
--   coach_sales           what was agreed when a lead was won
--   coach_sale_payments   money that came in against a sale, typed in (filled from round 3)
--
-- A workspace is its owner: `ws` is the owning coach's user id. A coach working alone is the owner of their
-- own workspace and holds every role.
--
-- The rules that hold:
--   * Nobody reads these tables through the API. Everything is a sales_* function that checks the caller's
--     role first: the owner sees every lead; a setter sees their own leads and the unassigned ones; a closer
--     sees leads they close or set.
--   * A setter or closer is given nothing here that reads a client, a diary, a check-in or a message, and
--     nothing in the coach_* client functions knows a seat exists: the wall is that there is no door.
--   * A stage has a name the owner may change and one of eight fixed kinds the figures count from
--     (new, working, booked, showed, offer, won, lost, nurture), so a rename never moves a figure.
--   * Every definition of a sales figure lives in one function, sales_figures. Coach Command reads the
--     business from it and never from these tables.
--   * A lead is someone who never agreed to Ember's terms: the owner can delete one, and everything about
--     them goes with the row.

-- ---------- tables ----------
create table public.coach_sales_settings (
  ws         uuid primary key references auth.users on delete cascade,
  body       jsonb not null default '{}'::jsonb check (pg_column_size(body) <= 60000),
  -- how many people were deleted, so the figures can say so without keeping anything about them
  deleted    integer not null default 0,
  updated_at timestamptz not null default now()
);

create table public.coach_sales_seats (
  id         uuid primary key default gen_random_uuid(),
  ws         uuid not null references auth.users on delete cascade,
  user_id    uuid references auth.users on delete cascade,
  code       text not null unique,
  name       text not null default '' check (char_length(name) <= 40),
  setter     boolean not null default false,
  closer     boolean not null default false,
  status     text not null default 'invited' check (status in ('invited', 'active', 'removed')),
  created_at timestamptz not null default now(),
  joined_at  timestamptz
);
create index coach_sales_seats_ws on public.coach_sales_seats (ws, status);
create unique index coach_sales_seats_one on public.coach_sales_seats (ws, user_id) where status = 'active';

create table public.coach_leads (
  id           uuid primary key default gen_random_uuid(),
  ws           uuid not null references auth.users on delete cascade,
  first        text not null check (char_length(btrim(first)) between 1 and 40),
  last         text not null default '' check (char_length(last) <= 40),
  email        text not null default '' check (char_length(email) <= 120),
  phone        text not null default '' check (char_length(phone) <= 24),
  ig           text not null default '' check (char_length(ig) <= 40),
  handle       text not null default '' check (char_length(handle) <= 60),
  contact      text not null default '' check (char_length(contact) <= 80),
  country      text not null default '' check (char_length(country) <= 40),
  tz           text not null default '' check (char_length(tz) <= 40),
  src          text not null default '' check (char_length(src) <= 24),
  src_tag      text not null default '' check (char_length(src_tag) <= 40),
  stage        text not null default 'new' check (char_length(stage) <= 16),
  kind         text not null default 'new'
               check (kind in ('new', 'working', 'booked', 'showed', 'offer', 'won', 'lost', 'nurture')),
  stage_at     timestamptz not null default now(),
  setter       uuid references auth.users on delete set null,
  closer       uuid references auth.users on delete set null,
  value        numeric(10, 2) check (value is null or (value >= 0 and value <= 9999999)),
  tags         text[] not null default '{}' check (cardinality(tags) <= 8),
  qual         jsonb not null default '{}'::jsonb check (pg_column_size(qual) <= 8000),
  lost_reason  text not null default '' check (char_length(lost_reason) <= 24),
  lost_note    text not null default '' check (char_length(lost_note) <= 200),
  back_on      date,
  -- the words of the one note pinned to the card
  pin          text check (pin is null or char_length(pin) <= 200),
  -- the application to the coach's page this lead came from, the invitation made for them, and the client
  -- link once they are in
  app          uuid references public.coach_applications on delete set null,
  invite_code  text,
  link_id      uuid references public.coach_links on delete set null,
  -- what was carried over from the coach's own list: its id there, so it is carried once
  old          text,
  imported     boolean not null default false,
  noshow       boolean not null default false,
  consent      jsonb not null default '{}'::jsonb check (pg_column_size(consent) <= 2000),
  -- the last thing said or noted, for the card
  last_at      timestamptz,
  last_line    text not null default '' check (char_length(last_line) <= 140),
  last_dir     text not null default '' check (last_dir in ('', 'us', 'them', 'note')),
  first_touch  timestamptz,
  merged_into  uuid references public.coach_leads on delete set null,
  created_by   uuid references auth.users on delete set null,
  created_at   timestamptz not null default now()
);
create index coach_leads_ws on public.coach_leads (ws, kind) where merged_into is null;
create unique index coach_leads_old on public.coach_leads (ws, old) where old is not null;
create index coach_leads_email on public.coach_leads (ws, lower(email)) where email <> '';
create index coach_leads_code on public.coach_leads (invite_code) where invite_code is not null;

create table public.coach_lead_events (
  id      bigint generated always as identity primary key,
  lead_id uuid not null references public.coach_leads on delete cascade,
  ws      uuid not null,
  at      timestamptz not null default now(),
  by      uuid references auth.users on delete set null,
  kind    text not null check (char_length(kind) <= 16),
  body    jsonb not null default '{}'::jsonb check (pg_column_size(body) <= 12000)
);
create index coach_lead_events_lead on public.coach_lead_events (lead_id, at desc);
create index coach_lead_events_ws on public.coach_lead_events (ws, kind, at);

create table public.coach_lead_tasks (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references public.coach_leads on delete cascade,
  ws         uuid not null,
  what       text not null check (char_length(btrim(what)) between 1 and 200),
  due        date not null,
  tm         text not null default '' check (tm = '' or tm ~ '^[0-2][0-9]:[0-5][0-9]$'),
  who        uuid references auth.users on delete set null,
  done_at    timestamptz,
  done_by    uuid references auth.users on delete set null,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index coach_lead_tasks_lead on public.coach_lead_tasks (lead_id) where done_at is null;
create index coach_lead_tasks_ws on public.coach_lead_tasks (ws, due) where done_at is null;

-- A call with a lead. Nothing writes it until round 2; it is here so the figures have their shape from the
-- first day.
create table public.coach_calls (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.coach_leads on delete cascade,
  ws           uuid not null,
  type         text not null default '' check (char_length(type) <= 16),
  booked_at    timestamptz not null default now(),
  booked_by    uuid references auth.users on delete set null,
  starts_at    timestamptz not null,
  mins         integer not null default 30 check (mins between 5 and 240),
  first        boolean not null default true,
  -- who set and who took it, as they stood when it was booked: handing the lead on later moves no figure
  setter       uuid references auth.users on delete set null,
  closer       uuid references auth.users on delete set null,
  moved_at     timestamptz,
  cancelled_at timestamptz,
  cancelled_by text not null default '' check (cancelled_by in ('', 'lead', 'team')),
  outcome      text check (outcome in ('showed', 'no_show')),
  outcome_at   timestamptz,
  result       text check (result in ('won', 'offer', 'follow_up', 'lost', 'not_fit')),
  body         jsonb not null default '{}'::jsonb check (pg_column_size(body) <= 24000)
);
create index coach_calls_ws on public.coach_calls (ws, starts_at);
create index coach_calls_lead on public.coach_calls (lead_id);

create table public.coach_sales (
  id       uuid primary key default gen_random_uuid(),
  lead_id  uuid not null references public.coach_leads on delete cascade,
  ws       uuid not null,
  call_id  uuid references public.coach_calls on delete set null,
  won_at   timestamptz not null default now(),
  -- the total agreed over the term, typed in; empty until someone says
  value    numeric(10, 2) check (value is null or (value >= 0 and value <= 9999999)),
  offer    text not null default '' check (char_length(offer) <= 60),
  setter   uuid references auth.users on delete set null,
  closer   uuid references auth.users on delete set null,
  -- a lead moved back out of Won: the sale is set aside, not deleted, and counts nowhere
  void_at  timestamptz,
  body     jsonb not null default '{}'::jsonb check (pg_column_size(body) <= 12000)
);
create index coach_sales_ws on public.coach_sales (ws, won_at) where void_at is null;
create index coach_sales_lead on public.coach_sales (lead_id);

create table public.coach_sale_payments (
  id         uuid primary key default gen_random_uuid(),
  -- The one table of payments typed in. A payment against a sale names it; a client's fee or a session pack
  -- (the Money pages) has no sale and names the client and, where there is one, the term it pays.
  sale_id    uuid references public.coach_sales on delete cascade,
  ws         uuid not null,
  kind       text not null default 'sale' check (kind in ('sale', 'fee', 'pack', 'other')),
  client_ref text check (client_ref is null or char_length(client_ref) <= 64),
  term_id    uuid,
  paid_on    date not null,
  -- a refund is a payment below zero
  amount     numeric(10, 2) not null check (amount between -9999999 and 9999999),
  -- an ISO code; figures never add two currencies together
  currency   text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  how        text not null default '' check (char_length(how) <= 16),
  note       text check (note is null or char_length(note) <= 300),
  ref        text check (ref is null or char_length(ref) <= 80),
  src        text not null default 'typed' check (src in ('typed', 'stripe')),
  by         uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  check (kind <> 'sale' or sale_id is not null)
);
create index coach_sale_payments_ws on public.coach_sale_payments (ws, paid_on);

do $$
declare
  t text;
begin
  foreach t in array array['coach_sales_settings', 'coach_sales_seats', 'coach_leads', 'coach_lead_events',
    'coach_lead_tasks', 'coach_calls', 'coach_sales', 'coach_sale_payments']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end;
$$;

-- ---------- who may do what ----------
-- The caller's role in a workspace: 'owner', or the roles of their seat ('setter', 'closer', 'both'), or
-- null. The one place the rule is written.
create function public.sales_role(p_ws uuid) returns text
  language sql stable security definer set search_path = ''
as $$
  select case
    when (select auth.uid()) is null or p_ws is null then null
    when p_ws = (select auth.uid()) then 'owner'
    else (select case when s.setter and s.closer then 'both' when s.setter then 'setter'
                      when s.closer then 'closer' end
            from public.coach_sales_seats s
           where s.ws = p_ws and s.user_id = (select auth.uid()) and s.status = 'active')
  end;
$$;
revoke all on function public.sales_role(uuid) from public, anon, authenticated;

-- May the caller see this lead? The owner sees all; a setter their own and the unassigned; a closer the
-- leads they close or set.
create function public.sales_sees(l public.coach_leads) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select case public.sales_role(l.ws)
    when 'owner' then true
    when 'setter' then l.setter is null or l.setter = (select auth.uid())
    when 'closer' then l.closer = (select auth.uid()) or l.setter = (select auth.uid())
    when 'both' then l.setter is null or (select auth.uid()) in (l.setter, l.closer)
    else false
  end;
$$;
revoke all on function public.sales_sees(public.coach_leads) from public, anon, authenticated;

-- May the caller see money here? The owner always; someone in a seat only once the owner switched it on.
create function public.sales_money(p_ws uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select case public.sales_role(p_ws)
    when 'owner' then true
    when null then false
    else coalesce((select (s.body ->> 'seatMoney')::boolean from public.coach_sales_settings s where s.ws = p_ws), false)
  end;
$$;
revoke all on function public.sales_money(uuid) from public, anon, authenticated;

-- ---------- settings ----------
create function public.sales_default_stages() returns jsonb
  language sql immutable set search_path = ''
as $$
  select '[{"k":"new","n":"New","kind":"new"},{"k":"talk","n":"Talking","kind":"working"},
           {"k":"booked","n":"Call booked","kind":"booked"},{"k":"showed","n":"Showed","kind":"showed"},
           {"k":"won","n":"Won","kind":"won"},{"k":"lost","n":"Lost","kind":"lost"},
           {"k":"later","n":"Not now","kind":"nurture"}]'::jsonb;
$$;

-- the stages of a workspace: its own, or Ember's seven
create function public.sales_stages(p_ws uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select s.body -> 'stages' from public.coach_sales_settings s
      where s.ws = p_ws and jsonb_typeof(s.body -> 'stages') = 'array' and jsonb_array_length(s.body -> 'stages') > 0),
    public.sales_default_stages());
$$;
revoke all on function public.sales_stages(uuid) from public, anon, authenticated;

-- Stages are sound when each has a short key and name, the six kinds the figures need appear exactly once,
-- "working" one to four times and "offer" at most once.
create function public.sales_stages_ok(p jsonb) returns boolean
  language plpgsql immutable set search_path = ''
as $$
declare
  s jsonb;
  k text;
  n integer;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 12 then return false; end if;
  for s in select * from jsonb_array_elements(p) loop
    if coalesce(s ->> 'k', '') !~ '^[a-z0-9]{1,16}$' then return false; end if;
    if char_length(btrim(coalesce(s ->> 'n', ''))) not between 1 and 24 then return false; end if;
    if coalesce(s ->> 'kind', '') not in ('new', 'working', 'booked', 'showed', 'offer', 'won', 'lost', 'nurture') then
      return false;
    end if;
  end loop;
  if (select count(distinct x ->> 'k') from jsonb_array_elements(p) x) <> jsonb_array_length(p) then return false; end if;
  foreach k in array array['new', 'booked', 'showed', 'won', 'lost', 'nurture'] loop
    select count(*) into n from jsonb_array_elements(p) x where x ->> 'kind' = k;
    if n <> 1 then return false; end if;
  end loop;
  select count(*) into n from jsonb_array_elements(p) x where x ->> 'kind' = 'working';
  if n not between 1 and 4 then return false; end if;
  select count(*) into n from jsonb_array_elements(p) x where x ->> 'kind' = 'offer';
  return n <= 1;
end;
$$;

-- the kind of a stage in a workspace, or null when there is no such stage
create function public.sales_kind(p_ws uuid, p_stage text) returns text
  language sql stable security definer set search_path = ''
as $$
  select x ->> 'kind' from jsonb_array_elements(public.sales_stages(p_ws)) x where x ->> 'k' = p_stage;
$$;
revoke all on function public.sales_kind(uuid, text) from public, anon, authenticated;

-- the first stage of a kind in a workspace
create function public.sales_stage_of(p_ws uuid, p_kind text) returns text
  language sql stable security definer set search_path = ''
as $$
  select x ->> 'k' from jsonb_array_elements(public.sales_stages(p_ws)) with ordinality as t(x, i)
   where x ->> 'kind' = p_kind order by i limit 1;
$$;
revoke all on function public.sales_stage_of(uuid, text) from public, anon, authenticated;

-- The workspaces the caller works in: their own, and any they hold a seat in. Each with its settings and
-- the people in it.
create function public.sales_home() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  mine as (
    select me.id as ws from me where me.id is not null
    union
    select s.ws from public.coach_sales_seats s, me where s.user_id = me.id and s.status = 'active'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'ws', m.ws,
    'role', public.sales_role(m.ws),
    'settings', coalesce((select s.body from public.coach_sales_settings s where s.ws = m.ws), '{}'::jsonb),
    'stages', public.sales_stages(m.ws),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', s.user_id, 'seat', s.id, 'name', s.name,
                 'setter', s.setter, 'closer', s.closer, 'status', s.status) order by s.created_at)
                 from public.coach_sales_seats s
                where s.ws = m.ws and s.status <> 'removed'
                  and (public.sales_role(m.ws) = 'owner' or s.status = 'active')), '[]'::jsonb)
  ) order by (m.ws = (select id from me)) desc), '[]'::jsonb)
  from mine m;
$$;

-- The owner saves the workspace's settings. Stages must be sound, and a stage people stand in cannot go.
create function public.sales_settings_save(p jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  st jsonb := p -> 'stages';
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'bad_settings'; end if;
  if st is not null then
    if not public.sales_stages_ok(st) then raise exception 'bad_stages'; end if;
    if exists (select 1 from public.coach_leads l where l.ws = me and l.merged_into is null
                 and not exists (select 1 from jsonb_array_elements(st) x
                                  where x ->> 'k' = l.stage and x ->> 'kind' = l.kind)) then
      raise exception 'stage_in_use';
    end if;
  end if;
  insert into public.coach_sales_settings (ws, body) values (me, p)
    on conflict (ws) do update set body = excluded.body, updated_at = now();
end;
$$;

-- ---------- reading ----------
create function public.sales_lead_json(l public.coach_leads) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id, 'first', l.first, 'last', l.last, 'email', l.email, 'phone', l.phone, 'ig', l.ig,
    'handle', l.handle, 'contact', l.contact, 'country', l.country, 'tz', l.tz, 'src', l.src, 'tag', l.src_tag,
    'stage', l.stage, 'kind', l.kind, 'stageAt', l.stage_at, 'setter', l.setter, 'closer', l.closer,
    'value', case when public.sales_money(l.ws) then l.value end, 'tags', to_jsonb(l.tags), 'qual', l.qual, 'lostWhy', l.lost_reason, 'lostNote', l.lost_note,
    'backOn', l.back_on, 'pin', l.pin, 'app', l.app, 'code', l.invite_code, 'link', l.link_id,
    'imported', l.imported, 'noshow', l.noshow, 'consent', l.consent, 'lastAt', l.last_at, 'lastLine', l.last_line,
    'lastDir', l.last_dir, 'firstTouch', l.first_touch, 'at', l.created_at,
    'next', (select jsonb_build_object('id', t.id, 'what', t.what, 'due', t.due, 'tm', t.tm, 'who', t.who)
               from public.coach_lead_tasks t where t.lead_id = l.id and t.done_at is null
              order by t.due, t.tm, t.created_at limit 1),
    'tasks', (select count(*) from public.coach_lead_tasks t where t.lead_id = l.id and t.done_at is null)
  );
$$;
revoke all on function public.sales_lead_json(public.coach_leads) from public, anon, authenticated;

-- every lead of a workspace the caller may see
create function public.sales_leads(p_ws uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.sales_role(p_ws) is null then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(public.sales_lead_json(l) order by l.created_at desc)
                     from public.coach_leads l
                    where l.ws = p_ws and l.merged_into is null and public.sales_sees(l)), '[]'::jsonb);
end;
$$;

-- one lead in full: the row, its open and lately done tasks, and thirty events before a moment
create function public.sales_lead(p_id uuid, p_before timestamptz default null) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.coach_leads;
begin
  select * into l from public.coach_leads x where x.id = p_id;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  return jsonb_build_object(
    'lead', public.sales_lead_json(l),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'what', t.what, 'due', t.due, 'tm', t.tm,
               'who', t.who, 'doneAt', t.done_at, 'by', t.created_by) order by (t.done_at is not null), t.due, t.tm)
               from (select * from public.coach_lead_tasks t0 where t0.lead_id = l.id
                      order by (t0.done_at is not null), t0.due limit 40) t), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'by', e.by, 'kind', e.kind,
               'body', case when e.kind = 'sale' and not public.sales_money(l.ws) then '{}'::jsonb else e.body end)
               order by e.at desc, e.id desc)
               from (select * from public.coach_lead_events e0
                      where e0.lead_id = l.id and (p_before is null or e0.at < p_before)
                      order by e0.at desc, e0.id desc limit 30) e), '[]'::jsonb),
    'more', (select count(*) > 30 from public.coach_lead_events e
              where e.lead_id = l.id and (p_before is null or e.at < p_before))
  );
end;
$$;

-- ---------- writing ----------
create function public.sales_event(p_lead uuid, p_ws uuid, p_kind text, p_body jsonb, p_at timestamptz default null)
  returns bigint
  language sql security definer set search_path = ''
as $$
  insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
    values (p_lead, p_ws, (select auth.uid()), p_kind, coalesce(p_body, '{}'::jsonb), coalesce(p_at, now()))
    returning id;
$$;
revoke all on function public.sales_event(uuid, uuid, text, jsonb, timestamptz) from public, anon, authenticated;

create function public.sales_phone_key(p text) returns text
  language sql immutable set search_path = ''
as $$
  select case when length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) >= 9
              then right(regexp_replace(p, '\D', '', 'g'), 9) else '' end;
$$;
create function public.sales_ig_key(p text) returns text
  language sql immutable set search_path = ''
as $$
  select lower(regexp_replace(regexp_replace(btrim(coalesce(p, '')), '^.*instagram\.com/', ''), '^@|[/?].*$', '', 'g'));
$$;

-- The lead in a workspace who is the same person: the same email, phone or Instagram handle. Never by name.
create function public.sales_same(p_ws uuid, p_email text, p_phone text, p_ig text, p_not uuid default null)
  returns uuid
  language sql stable security definer set search_path = ''
as $$
  select l.id from public.coach_leads l
   where l.ws = p_ws and l.merged_into is null and (p_not is null or l.id <> p_not)
     and ((btrim(coalesce(p_email, '')) <> '' and lower(l.email) = lower(btrim(p_email)))
       or (public.sales_phone_key(p_phone) <> '' and public.sales_phone_key(l.phone) = public.sales_phone_key(p_phone))
       or (public.sales_ig_key(p_ig) <> '' and public.sales_ig_key(l.ig) = public.sales_ig_key(p_ig)))
   order by l.created_at limit 1;
$$;
revoke all on function public.sales_same(uuid, text, text, text, uuid) from public, anon, authenticated;

create function public.sales_tags(p jsonb) returns text[]
  language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(t), '{}') from (
    select distinct left(btrim(x), 24) as t from jsonb_array_elements_text(
      case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x
     where btrim(x) <> '' limit 8) s;
$$;

-- Add a lead, or change one. Only a first name is needed. Someone who is already there (the same email,
-- phone or Instagram handle) is not added twice: what was typed is noted on the lead already there.
create function public.sales_lead_save(p_ws uuid, p_id uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  role text := public.sales_role(p_ws);
  l public.coach_leads;
  same uuid;
  changed text[] := '{}';
  v_first text := left(btrim(coalesce(p ->> 'first', '')), 40);
  v_email text := lower(left(btrim(coalesce(p ->> 'email', '')), 120));
  v_phone text := left(regexp_replace(btrim(coalesce(p ->> 'phone', '')), '[^0-9+ ]', '', 'g'), 24);
  v_ig text := left(public.sales_ig_key(p ->> 'ig'), 40);
  v_value numeric := case when coalesce(p ->> 'value', '') ~ '^\d+(\.\d+)?$' then least((p ->> 'value')::numeric, 9999999) end;
  note text := left(btrim(coalesce(p ->> 'note', '')), 2000);
  new_id uuid;
begin
  if role is null then raise exception 'not_allowed'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;

  if p_id is null then
    if v_first = '' then raise exception 'no_name'; end if;
    same := public.sales_same(p_ws, v_email, v_phone, v_ig);
    if same is not null then
      perform public.sales_event(same, p_ws, 'again', jsonb_build_object('t', note, 'src', left(coalesce(p ->> 'src', ''), 24)));
      return jsonb_build_object('id', same, 'dup', true);
    end if;
    insert into public.coach_leads (ws, first, last, email, phone, ig, handle, contact, country, tz, src, src_tag,
        stage, kind, setter, closer, value, tags, created_by, imported)
      values (p_ws, v_first, left(btrim(coalesce(p ->> 'last', '')), 40), v_email, v_phone, v_ig,
        left(btrim(coalesce(p ->> 'handle', '')), 60), left(btrim(coalesce(p ->> 'contact', '')), 80),
        left(btrim(coalesce(p ->> 'country', '')), 40), left(btrim(coalesce(p ->> 'tz', '')), 40),
        left(btrim(coalesce(p ->> 'src', '')), 24), left(btrim(coalesce(p ->> 'tag', '')), 40),
        public.sales_stage_of(p_ws, 'new'), 'new',
        -- whoever adds a lead sets it, unless they only close
        case when role = 'closer' then null else me end,
        case when role = 'closer' then me end,
        v_value, public.sales_tags(p -> 'tags'), me, coalesce((p ->> 'imported')::boolean, false))
      returning id into new_id;
    perform public.sales_event(new_id, p_ws, 'created', jsonb_build_object('src', left(coalesce(p ->> 'src', ''), 24),
      'how', left(coalesce(p ->> 'how', 'hand'), 12)));
    if note <> '' then
      perform public.sales_event(new_id, p_ws, 'note', jsonb_build_object('t', note));
      update public.coach_leads set last_at = now(), last_line = left(note, 140), last_dir = 'note' where id = new_id;
    end if;
    return jsonb_build_object('id', new_id);
  end if;

  select * into l from public.coach_leads x where x.id = p_id and x.ws = p_ws for update;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if p ? 'first' and v_first = '' then raise exception 'no_name'; end if;
  if p ? 'first' and v_first <> l.first then l.first := v_first; changed := array_append(changed, 'name'); end if;
  if p ? 'last' and left(btrim(p ->> 'last'), 40) is distinct from l.last then
    l.last := left(btrim(coalesce(p ->> 'last', '')), 40); changed := array_append(changed, 'name');
  end if;
  if p ? 'email' and v_email <> l.email then l.email := v_email; changed := array_append(changed, 'email'); end if;
  if p ? 'phone' and v_phone <> l.phone then l.phone := v_phone; changed := array_append(changed, 'phone'); end if;
  if p ? 'ig' and v_ig <> l.ig then l.ig := v_ig; changed := array_append(changed, 'Instagram'); end if;
  if p ? 'handle' and left(btrim(coalesce(p ->> 'handle', '')), 60) <> l.handle then
    l.handle := left(btrim(coalesce(p ->> 'handle', '')), 60); changed := array_append(changed, 'handle');
  end if;
  if p ? 'contact' and left(btrim(coalesce(p ->> 'contact', '')), 80) <> l.contact then
    l.contact := left(btrim(coalesce(p ->> 'contact', '')), 80); changed := array_append(changed, 'how to reach them');
  end if;
  if p ? 'country' and left(btrim(coalesce(p ->> 'country', '')), 40) <> l.country then
    l.country := left(btrim(coalesce(p ->> 'country', '')), 40); changed := array_append(changed, 'country');
  end if;
  if p ? 'tz' and left(btrim(coalesce(p ->> 'tz', '')), 40) <> l.tz then
    l.tz := left(btrim(coalesce(p ->> 'tz', '')), 40); changed := array_append(changed, 'time zone');
  end if;
  -- the first source is never overwritten: a later one is only noted
  if p ? 'src' and left(btrim(coalesce(p ->> 'src', '')), 24) <> l.src then
    if l.src = '' then l.src := left(btrim(p ->> 'src'), 24); changed := array_append(changed, 'source');
    else perform public.sales_event(l.id, p_ws, 'src', jsonb_build_object('src', left(btrim(p ->> 'src'), 24)));
    end if;
  end if;
  if p ? 'tag' and l.src_tag = '' and btrim(coalesce(p ->> 'tag', '')) <> '' then l.src_tag := left(btrim(p ->> 'tag'), 40); end if;
  if p ? 'value' and v_value is distinct from l.value then l.value := v_value; changed := array_append(changed, 'expected value'); end if;
  if p ? 'tags' and public.sales_tags(p -> 'tags') <> l.tags then l.tags := public.sales_tags(p -> 'tags'); changed := array_append(changed, 'tags'); end if;
  if p ? 'qual' and jsonb_typeof(p -> 'qual') = 'object' and (p -> 'qual') <> l.qual then
    l.qual := p -> 'qual'; changed := array_append(changed, 'qualifying answers');
  end if;
  if cardinality(changed) = 0 then return jsonb_build_object('id', l.id); end if;
  same := public.sales_same(p_ws, case when 'email' = any(changed) then l.email end,
                            case when 'phone' = any(changed) then l.phone end,
                            case when 'Instagram' = any(changed) then l.ig end, l.id);
  update public.coach_leads set first = l.first, last = l.last, email = l.email, phone = l.phone, ig = l.ig,
      handle = l.handle, contact = l.contact, country = l.country, tz = l.tz, src = l.src, src_tag = l.src_tag,
      value = l.value, tags = l.tags, qual = l.qual
    where id = l.id;
  perform public.sales_event(l.id, p_ws, 'edit', jsonb_build_object('f', to_jsonb(changed)));
  return jsonb_build_object('id', l.id) || case when same is null then '{}'::jsonb else jsonb_build_object('same', same) end;
end;
$$;

-- Who sets and who closes a lead. The owner hands a lead to anyone in the workspace; a setter may take an
-- unassigned lead or hand on their own.
create function public.sales_lead_assign(p_id uuid, p_setter uuid, p_closer uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_leads;
  role text;
  ok_setter boolean;
  ok_closer boolean;
begin
  select * into l from public.coach_leads x where x.id = p_id for update;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  role := public.sales_role(l.ws);
  ok_setter := p_setter is null or p_setter = l.ws or exists (select 1 from public.coach_sales_seats s
                 where s.ws = l.ws and s.user_id = p_setter and s.status = 'active' and s.setter);
  ok_closer := p_closer is null or p_closer = l.ws or exists (select 1 from public.coach_sales_seats s
                 where s.ws = l.ws and s.user_id = p_closer and s.status = 'active' and s.closer);
  if not ok_setter or not ok_closer then raise exception 'not_in_team'; end if;
  if role <> 'owner' then
    -- a seat may take a lead nobody has, or hand on one that is theirs; the closer is the owner's to change
    if p_closer is distinct from l.closer then raise exception 'not_allowed'; end if;
    if not (l.setter is null and p_setter = me) and not (l.setter = me) then raise exception 'not_allowed'; end if;
  end if;
  if p_setter is not distinct from l.setter and p_closer is not distinct from l.closer then return; end if;
  update public.coach_leads set setter = p_setter, closer = p_closer where id = l.id;
  perform public.sales_event(l.id, l.ws, 'owner', jsonb_build_object('setter', p_setter, 'closer', p_closer,
    'was', jsonb_build_object('setter', l.setter, 'closer', l.closer)));
end;
$$;

-- Move a lead to a stage. A move records the fact the stage stands for: Lost takes a reason, Not now a day to
-- come back (which becomes a task), Won writes the sale. Moving back out of Won sets the sale aside.
create function public.sales_lead_move(p_id uuid, p_to text, p jsonb default '{}'::jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_leads;
  role text;
  k text;
  why text := left(btrim(coalesce(p ->> 'why', '')), 24);
  back date := case when coalesce(p ->> 'back', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'back')::date end;
  v_value numeric := case when coalesce(p ->> 'value', '') ~ '^\d+(\.\d+)?$' then least((p ->> 'value')::numeric, 9999999) end;
begin
  select * into l from public.coach_leads x where x.id = p_id for update;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  role := public.sales_role(l.ws);
  k := public.sales_kind(l.ws, p_to);
  if k is null then raise exception 'no_stage'; end if;
  if p_to = l.stage then return; end if;
  if k = 'won' and role = 'setter' then raise exception 'not_allowed'; end if;
  if k = 'lost' and why = '' then raise exception 'no_reason'; end if;
  if k = 'nurture' and back is null then raise exception 'no_day'; end if;

  if l.kind = 'won' and k <> 'won' then
    update public.coach_sales set void_at = now() where lead_id = l.id and void_at is null;
  end if;
  update public.coach_leads
     set stage = p_to, kind = k, stage_at = now(),
         lost_reason = case when k = 'lost' then why else '' end,
         lost_note = case when k = 'lost' then left(btrim(coalesce(p ->> 'note', '')), 200) else '' end,
         back_on = case when k = 'nurture' then back end,
         value = coalesce(v_value, value),
         noshow = case when k in ('booked', 'showed', 'won') then false else noshow end
   where id = l.id;
  perform public.sales_event(l.id, l.ws, 'stage', jsonb_strip_nulls(jsonb_build_object('from', l.stage, 'to', p_to,
    'fk', l.kind, 'tk', k, 'why', nullif(why, ''), 'back', back)));
  if k = 'nurture' then
    insert into public.coach_lead_tasks (lead_id, ws, what, due, who, created_by)
      values (l.id, l.ws, 'Come back to them', back, coalesce(l.setter, l.ws), me);
  end if;
  if k = 'won' then
    insert into public.coach_sales (lead_id, ws, value, setter, closer, offer)
      values (l.id, l.ws, coalesce(v_value, l.value), l.setter, coalesce(l.closer, case when role = 'setter' then null else me end),
              left(btrim(coalesce(p ->> 'offer', '')), 60));
    perform public.sales_event(l.id, l.ws, 'sale', jsonb_strip_nulls(jsonb_build_object('value', coalesce(v_value, l.value),
      'offer', nullif(left(btrim(coalesce(p ->> 'offer', '')), 60), ''))));
  end if;
end;
$$;

-- A note, or a conversation logged from another app. A conversation is the team's own record of what was
-- said: it carries who logged it, and Ember never received it. The first one moves a new lead to working.
create function public.sales_lead_log(p_id uuid, p_kind text, p jsonb) returns bigint
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  t text := btrim(coalesce(p ->> 't', ''));
  dir text := case when p ->> 'dir' = 'them' then 'them' else 'us' end;
  ch text := case when p ->> 'ch' in ('ig', 'wa', 'phone', 'sms', 'email', 'person', 'other') then p ->> 'ch' else 'other' end;
  at_ timestamptz := case when coalesce(p ->> 'at', '') <> '' then least((p ->> 'at')::timestamptz, now()) else now() end;
  ev bigint;
  to_stage text;
begin
  select * into l from public.coach_leads x where x.id = p_id for update;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if p_kind not in ('note', 'talk') then raise exception 'bad_kind'; end if;
  if t = '' then raise exception 'empty'; end if;
  if p_kind = 'note' then
    ev := public.sales_event(l.id, l.ws, 'note', jsonb_build_object('t', left(t, 2000)));
    update public.coach_leads set last_at = now(), last_line = left(t, 140), last_dir = 'note' where id = l.id;
    return ev;
  end if;
  ev := public.sales_event(l.id, l.ws, 'talk', jsonb_build_object('t', left(t, 4000), 'ch', ch, 'dir', dir,
          'paste', coalesce((p ->> 'paste')::boolean, false)), at_);
  update public.coach_leads
     set last_at = greatest(coalesce(last_at, at_), at_),
         last_line = case when last_at is null or at_ >= last_at then left(t, 140) else last_line end,
         last_dir = case when last_at is null or at_ >= last_at then dir else last_dir end,
         first_touch = case when dir = 'us' or coalesce((p ->> 'paste')::boolean, false)
                            then least(coalesce(first_touch, at_), at_) else first_touch end
   where id = l.id;
  if l.kind = 'new' then
    to_stage := public.sales_stage_of(l.ws, 'working');
    update public.coach_leads set stage = to_stage, kind = 'working', stage_at = now() where id = l.id;
    insert into public.coach_lead_events (lead_id, ws, by, kind, body)
      values (l.id, l.ws, null, 'stage', jsonb_build_object('from', l.stage, 'to', to_stage, 'fk', 'new', 'tk', 'working'));
  end if;
  return ev;
end;
$$;

-- Its writer changes a note or a logged conversation; the timeline says it was changed.
create function public.sales_event_edit(p_event bigint, p_t text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  e public.coach_lead_events;
begin
  select * into e from public.coach_lead_events x where x.id = p_event;
  if e.id is null or e."by" is distinct from (select auth.uid()) or e.kind not in ('note', 'talk')
     or public.sales_role(e.ws) is null then
    raise exception 'not_found';
  end if;
  if btrim(coalesce(p_t, '')) = '' then raise exception 'empty'; end if;
  update public.coach_lead_events
     set body = body || jsonb_build_object('t', left(btrim(p_t), case when e.kind = 'note' then 2000 else 4000 end), 'ed', now())
   where id = e.id;
end;
$$;

-- one note pinned on a lead, so it shows on the card
create function public.sales_lead_pin(p_id uuid, p_event bigint) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
begin
  select * into l from public.coach_leads x where x.id = p_id;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if p_event is not null and not exists (select 1 from public.coach_lead_events e
       where e.id = p_event and e.lead_id = l.id and e.kind = 'note') then
    raise exception 'not_found';
  end if;
  update public.coach_leads
     set pin = (select left(e.body ->> 't', 200) from public.coach_lead_events e where e.id = p_event)
   where id = l.id;
  update public.coach_lead_events set body = body - 'pin' where lead_id = l.id and body ? 'pin';
  if p_event is not null then
    update public.coach_lead_events set body = body || '{"pin":true}'::jsonb where id = p_event;
  end if;
end;
$$;

-- A task: what, a day, an optional time, and who it is for (the lead's setter unless said).
create function public.sales_task_save(p_lead uuid, p_id uuid, p jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_leads;
  t public.coach_lead_tasks;
  what_ text := left(btrim(coalesce(p ->> 'what', '')), 200);
  due_ date := case when coalesce(p ->> 'due', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'due')::date end;
  tm_ text := case when coalesce(p ->> 'tm', '') ~ '^[0-2][0-9]:[0-5][0-9]$' then p ->> 'tm' else '' end;
  who_ uuid := case when coalesce(p ->> 'who', '') ~ '^[0-9a-f-]{36}$' then (p ->> 'who')::uuid end;
  new_id uuid;
begin
  select * into l from public.coach_leads x where x.id = p_lead;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if what_ = '' then raise exception 'empty'; end if;
  if due_ is null then raise exception 'no_day'; end if;
  if who_ is not null and who_ <> l.ws and not exists (select 1 from public.coach_sales_seats s
       where s.ws = l.ws and s.user_id = who_ and s.status = 'active') then
    raise exception 'not_in_team';
  end if;
  if p_id is null then
    insert into public.coach_lead_tasks (lead_id, ws, what, due, tm, who, created_by)
      values (l.id, l.ws, what_, due_, tm_, coalesce(who_, l.setter, me), me) returning id into new_id;
    perform public.sales_event(l.id, l.ws, 'task', jsonb_build_object('what', what_, 'due', due_));
    return new_id;
  end if;
  select * into t from public.coach_lead_tasks x where x.id = p_id and x.lead_id = l.id;
  if t.id is null then raise exception 'not_found'; end if;
  update public.coach_lead_tasks set what = what_, due = due_, tm = tm_, who = coalesce(who_, who) where id = t.id;
  if due_ <> t.due then
    perform public.sales_event(l.id, l.ws, 'task_moved', jsonb_strip_nulls(jsonb_build_object('what', what_, 'due', due_,
      'was', t.due, 'why', nullif(left(btrim(coalesce(p ->> 'why', '')), 120), ''))));
  end if;
  return t.id;
end;
$$;

create function public.sales_task_done(p_id uuid, p_done boolean) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  t public.coach_lead_tasks;
  l public.coach_leads;
begin
  select * into t from public.coach_lead_tasks x where x.id = p_id;
  select * into l from public.coach_leads x where x.id = t.lead_id;
  if t.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if p_done = (t.done_at is not null) then return; end if;
  update public.coach_lead_tasks
     set done_at = case when p_done then now() end, done_by = case when p_done then (select auth.uid()) end
   where id = t.id;
  if p_done then
    perform public.sales_event(l.id, l.ws, 'task_done', jsonb_build_object('what', t.what));
  end if;
end;
$$;

-- The owner deletes a person: the row, its history, tasks, calls and sale go together. A count is kept.
create function public.sales_lead_delete(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
begin
  select * into l from public.coach_leads x where x.id = p_id;
  if l.id is null or public.sales_role(l.ws) is distinct from 'owner' then raise exception 'not_found'; end if;
  delete from public.coach_leads where id = l.id;
  insert into public.coach_sales_settings (ws, deleted) values (l.ws, 1)
    on conflict (ws) do update set deleted = public.coach_sales_settings.deleted + 1;
end;
$$;

-- ---------- carrying over a coach's own list ----------
-- The leads a coach kept in their own record move here once. Each carries its old id, so sending the list
-- again adds nothing. One made from an application joins the lead that application already made.
create function public.sales_carry(p jsonb) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  x jsonb;
  n integer := 0;
  new_id uuid;
  st text;
  k text;
  at_ timestamptz;
  app_ uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 400 then raise exception 'bad_list'; end if;
  for x in select * from jsonb_array_elements(p) loop
    continue when coalesce(x ->> 'old', '') = '' or btrim(coalesce(x ->> 'first', '')) = '';
    continue when exists (select 1 from public.coach_leads l where l.ws = me and l.old = x ->> 'old');
    k := case when x ->> 'kind' in ('new', 'working', 'won', 'lost', 'nurture') then x ->> 'kind' else 'new' end;
    st := public.sales_stage_of(me, k);
    at_ := case when coalesce(x ->> 'at', '') ~ '^\d{4}-\d{2}-\d{2}$' then (x ->> 'at')::timestamptz else now() end;
    app_ := case when coalesce(x ->> 'app', '') ~ '^[0-9a-f-]{36}$' then (x ->> 'app')::uuid end;
    new_id := null;
    if app_ is not null then
      -- the application's own lead takes the coach's notes and stage
      update public.coach_leads l
         set old = x ->> 'old', contact = left(btrim(coalesce(x ->> 'contact', '')), 80),
             stage = case when l.kind in ('new', 'working') then st else l.stage end,
             kind = case when l.kind in ('new', 'working') then k else l.kind end
       where l.ws = me and l.app = app_ and l.old = 'app:' || app_::text
       returning l.id into new_id;
    end if;
    if new_id is null then
      insert into public.coach_leads (ws, first, last, email, phone, contact, src, stage, kind, stage_at, setter,
          back_on, created_by, created_at, old)
        values (me, left(btrim(x ->> 'first'), 40), left(btrim(coalesce(x ->> 'last', '')), 40),
          case when coalesce(x ->> 'email', '') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then lower(left(x ->> 'email', 120)) else '' end,
          left(regexp_replace(coalesce(x ->> 'phone', ''), '[^0-9+ ]', '', 'g'), 24),
          left(btrim(coalesce(x ->> 'contact', '')), 80), left(btrim(coalesce(x ->> 'src', '')), 24),
          st, k, at_, me, null, me, at_, x ->> 'old')
        returning id into new_id;
      insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
        values (new_id, me, me, 'created', '{"how":"carried"}'::jsonb, at_);
    end if;
    if btrim(coalesce(x ->> 'note', '')) <> '' then
      perform public.sales_event(new_id, me, 'note', jsonb_build_object('t', left(btrim(x ->> 'note'), 2000)));
      update public.coach_leads set last_at = now(), last_line = left(btrim(x ->> 'note'), 140), last_dir = 'note'
       where id = new_id;
    end if;
    if coalesce(x ->> 'follow', '') ~ '^\d{4}-\d{2}-\d{2}$' and k in ('new', 'working') then
      insert into public.coach_lead_tasks (lead_id, ws, what, due, who, created_by)
        values (new_id, me, 'Get back to them', (x ->> 'follow')::date, me, me);
    end if;
    if k = 'lost' then
      update public.coach_leads set lost_reason = 'before' where id = new_id and lost_reason = '';
    end if;
    -- someone already won is a sale on the day they were added, with no figure, so the count of clients won is whole
    if k = 'won' and not exists (select 1 from public.coach_sales s where s.lead_id = new_id) then
      insert into public.coach_sales (lead_id, ws, won_at, setter, closer) values (new_id, me, at_, me, me);
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------- applications to a coach's page are leads ----------
create function public.sales_on_application() returns trigger
  language plpgsql security definer set search_path = ''
as $$
-- the leads table has a column named old, as a trigger has a row
#variable_conflict use_column
declare
  lead uuid;
  first_ text := left(btrim(split_part(btrim(new.name), ' ', 1)), 40);
  last_ text := left(btrim(substr(btrim(new.name), length(split_part(btrim(new.name), ' ', 1)) + 1)), 40);
begin
  if tg_op = 'INSERT' then
    insert into public.coach_leads (ws, first, last, src, stage, kind, app, old, created_by, created_at,
        last_at, last_line, last_dir)
      values (new.coach_id, coalesce(nullif(first_, ''), 'Someone'), last_, coalesce(new.src, ''),
        public.sales_stage_of(new.coach_id, 'new'), 'new', new.id, 'app:' || new.id::text, null, new.created_at,
        case when new.note <> '' then new.created_at end, left(new.note, 140), case when new.note <> '' then 'them' else '' end)
      on conflict (ws, old) where old is not null do nothing
      returning id into lead;
    if lead is not null then
      insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
        values (lead, new.coach_id, null, 'created', jsonb_build_object('how', 'page', 'src', coalesce(new.src, '')), new.created_at);
      if new.note <> '' then
        insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
          values (lead, new.coach_id, null, 'applied', jsonb_build_object('t', new.note), new.created_at);
      end if;
    end if;
    return new;
  end if;
  select l.id into lead from public.coach_leads l where l.ws = new.coach_id and l.app = new.id and l.merged_into is null limit 1;
  if lead is null then return new; end if;
  if new.note is distinct from old.note and new.note <> '' then
    insert into public.coach_lead_events (lead_id, ws, by, kind, body)
      values (lead, new.coach_id, null, 'applied', jsonb_build_object('t', new.note));
  end if;
  if new.status = 'accepted' and old.status <> 'accepted' then
    update public.coach_leads set invite_code = new.code where id = lead;
    insert into public.coach_lead_events (lead_id, ws, by, kind, body)
      values (lead, new.coach_id, (select auth.uid()), 'invited', '{}'::jsonb);
  elsif new.status = 'declined' and old.status <> 'declined' then
    update public.coach_leads l
       set stage = public.sales_stage_of(l.ws, 'lost'), kind = 'lost', stage_at = now(), lost_reason = 'declined'
     where l.id = lead and l.kind in ('new', 'working');
    if found then
      insert into public.coach_lead_events (lead_id, ws, by, kind, body)
        values (lead, new.coach_id, (select auth.uid()), 'stage', jsonb_build_object('to', public.sales_stage_of(new.coach_id, 'lost'),
          'tk', 'lost', 'why', 'declined'));
    end if;
  end if;
  return new;
exception when others then
  -- a lead that cannot be written never stops someone applying or a coach answering
  raise warning 'sales_on_application: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.sales_on_application() from public, anon, authenticated;
create trigger sales_on_application after insert or update on public.coach_applications
  for each row execute function public.sales_on_application();

-- An invitation made for a lead: the lead remembers its code.
create function public.sales_lead_invited(p_id uuid, p_code text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
begin
  select * into l from public.coach_leads x where x.id = p_id for update;
  if l.id is null or public.sales_role(l.ws) is null or public.sales_role(l.ws) = 'setter' or not public.sales_sees(l) then
    raise exception 'not_found';
  end if;
  if not exists (select 1 from public.coach_links k where k.code = p_code and k.coach_id = l.ws) then
    raise exception 'no_invite';
  end if;
  update public.coach_leads set invite_code = p_code where id = l.id;
  perform public.sales_event(l.id, l.ws, 'invited', '{}'::jsonb);
end;
$$;

-- When the person accepts, the lead says so, joins its client link, and stands in Won.
create function public.sales_on_link() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  won text;
begin
  if new.status = 'active' and old.status = 'invited' and new.code is not null then
    select * into l from public.coach_leads x
     where x.ws = new.coach_id and x.invite_code = new.code and x.merged_into is null limit 1;
    if l.id is not null then
      won := public.sales_stage_of(l.ws, 'won');
      update public.coach_leads
         set link_id = new.id, stage = case when kind = 'won' then stage else won end, kind = 'won',
             stage_at = case when kind = 'won' then stage_at else now() end
       where id = l.id;
      insert into public.coach_lead_events (lead_id, ws, by, kind, body) values (l.id, l.ws, null, 'accepted', '{}'::jsonb);
      if l.kind <> 'won' then
        insert into public.coach_sales (lead_id, ws, value, setter, closer) values (l.id, l.ws, l.value, l.setter, l.closer);
        insert into public.coach_lead_events (lead_id, ws, by, kind, body)
          values (l.id, l.ws, null, 'stage', jsonb_build_object('from', l.stage, 'to', won, 'fk', l.kind, 'tk', 'won'));
      end if;
    end if;
  end if;
  return new;
exception when others then
  raise warning 'sales_on_link: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.sales_on_link() from public, anon, authenticated;
create trigger sales_on_link after update of status on public.coach_links
  for each row execute function public.sales_on_link();

-- applications already made become leads now, as the trigger would have made them
insert into public.coach_leads (ws, first, last, src, stage, kind, app, old, created_at, invite_code,
    last_at, last_line, last_dir, lost_reason)
  select a.coach_id,
         coalesce(nullif(left(btrim(split_part(btrim(a.name), ' ', 1)), 40), ''), 'Someone'),
         left(btrim(substr(btrim(a.name), length(split_part(btrim(a.name), ' ', 1)) + 1)), 40),
         coalesce(a.src, ''),
         case a.status when 'declined' then 'lost' when 'accepted' then 'talk' else 'new' end,
         case a.status when 'declined' then 'lost' when 'accepted' then 'working' else 'new' end,
         a.id, 'app:' || a.id::text, a.created_at, case when a.status = 'accepted' then a.code end,
         case when a.note <> '' then a.created_at end, left(a.note, 140), case when a.note <> '' then 'them' else '' end,
         case when a.status = 'declined' then 'declined' else '' end
    from public.coach_applications a;
insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
  select l.id, l.ws, null, 'created', jsonb_build_object('how', 'page', 'src', l.src), l.created_at
    from public.coach_leads l where l.old like 'app:%';
insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
  select l.id, l.ws, null, 'applied', jsonb_build_object('t', a.note), a.created_at
    from public.coach_leads l join public.coach_applications a on a.id = l.app where a.note <> '';
-- an application whose invitation was already accepted is a client: it stands in Won
update public.coach_leads l
   set kind = 'won', stage = 'won', link_id = k.id, stage_at = coalesce(k.accepted_at, now())
  from public.coach_links k
 where l.invite_code is not null and k.code = l.invite_code and k.coach_id = l.ws and k.status in ('active', 'paused');
insert into public.coach_sales (lead_id, ws, won_at)
  select l.id, l.ws, l.stage_at from public.coach_leads l where l.kind = 'won';

-- ---------- the figures ----------
-- Every definition of a sales figure, in one place (the plan's Definitions). A period is two dates, both
-- counted, in the workspace's time zone. Counts and sums only: never a name. `p_by` splits the same figures
-- by 'src', 'setter' or 'closer'.
--   leads       leads created in the period (an imported one counts on the date its file gave)
--   contacted   of those, how many the team has logged a conversation with
--   booked      calls booked in the period, by the day they were booked
--   due         calls whose start fell in the period and were not cancelled or moved before it
--   showed      of the calls due, those that showed;  noout: those with no outcome yet
--   showedLeads leads whose first call they showed for fell in the period;  wonOfShowed: of those, won
--   won         sales dated in the period;  contracted: the sum of their value
--   collected   payments dated in the period, refunds taken off;  refunds: the refunds alone, below zero
--   pipeline    expected value of leads standing in booked, showed and offer now (not a period figure)
create function public.sales_figures(p_ws uuid, p_from date, p_to date, p_by text default '') returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  role text := public.sales_role(p_ws);
  me uuid := (select auth.uid());
  zone text := coalesce((select nullif(s.body ->> 'tz', '') from public.coach_sales_settings s where s.ws = p_ws), 'Europe/Dublin');
  t0 timestamptz;
  t1 timestamptz;
  res jsonb;
begin
  if role is null then raise exception 'not_allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'bad_period'; end if;
  if p_by not in ('', 'src', 'setter', 'closer') then raise exception 'bad_by'; end if;
  begin
    t0 := (p_from::timestamp at time zone zone);
  exception when others then
    zone := 'Europe/Dublin';
    t0 := (p_from::timestamp at time zone zone);
  end;
  t1 := ((p_to + 1)::timestamp at time zone zone);

  with
  -- a seat reads only its own rows; the owner reads all
  ld as (
    select l.*, case p_by when 'src' then l.src when 'setter' then coalesce(l.setter::text, '')
                          when 'closer' then coalesce(l.closer::text, '') else '' end as k
      from public.coach_leads l
     where l.ws = p_ws and l.merged_into is null
       and (role = 'owner' or me in (l.setter, l.closer))
  ),
  cl as (
    select c.*, case p_by when 'src' then l.src when 'setter' then coalesce(c.setter::text, '')
                          when 'closer' then coalesce(c.closer::text, '') else '' end as k
      from public.coach_calls c join public.coach_leads l on l.id = c.lead_id
     where c.ws = p_ws and l.merged_into is null and (role = 'owner' or me in (c.setter, c.closer))
  ),
  sl as (
    select s.*, case p_by when 'src' then l.src when 'setter' then coalesce(s.setter::text, '')
                          when 'closer' then coalesce(s.closer::text, '') else '' end as k
      from public.coach_sales s join public.coach_leads l on l.id = s.lead_id
     where s.ws = p_ws and s.void_at is null and l.merged_into is null
       and (role = 'owner' or me in (s.setter, s.closer))
  ),
  first_show as (
    select distinct on (c.lead_id) c.lead_id, c.starts_at, c.k
      from cl c where c.outcome = 'showed' order by c.lead_id, c.starts_at
  ),
  keys as (
    select k from ld union select k from cl union select k from sl
  ),
  rows as (
    select q.k,
      (select count(*) from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1) as leads,
      (select count(*) from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1 and ld.first_touch is not null) as contacted,
      (select count(*) from cl where cl.k = q.k and cl.booked_at >= t0 and cl.booked_at < t1) as booked,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null) as due,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null and cl.outcome = 'showed') as showed,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null
          and cl.outcome is null and cl.starts_at < now()) as noout,
      (select count(*) from first_show f where f.k = q.k and f.starts_at >= t0 and f.starts_at < t1) as showed_leads,
      (select count(*) from first_show f where f.k = q.k and f.starts_at >= t0 and f.starts_at < t1
          and exists (select 1 from sl where sl.lead_id = f.lead_id)) as won_of_showed,
      (select count(*) from sl where sl.k = q.k and sl.won_at >= t0 and sl.won_at < t1) as won,
      (select coalesce(sum(sl.value), 0) from sl where sl.k = q.k and sl.won_at >= t0 and sl.won_at < t1) as contracted,
      (select coalesce(sum(p.amount), 0) from public.coach_sale_payments p join sl on sl.id = p.sale_id
        where sl.k = q.k and p.paid_on between p_from and p_to) as collected,
      (select coalesce(sum(p.amount), 0) from public.coach_sale_payments p join sl on sl.id = p.sale_id
        where sl.k = q.k and p.paid_on between p_from and p_to and p.amount < 0) as refunds,
      (select coalesce(sum(ld.value), 0) from ld where ld.k = q.k and ld.kind in ('booked', 'showed', 'offer')) as pipeline
    from keys q
  )
  select coalesce(jsonb_agg(jsonb_build_object('k', r.k, 'leads', r.leads, 'contacted', r.contacted, 'booked', r.booked,
      'due', r.due, 'showed', r.showed, 'noout', r.noout, 'showedLeads', r.showed_leads, 'wonOfShowed', r.won_of_showed,
      'won', r.won, 'contracted', r.contracted, 'collected', r.collected, 'refunds', r.refunds, 'pipeline', r.pipeline)
      order by r.leads desc, r.k), '[]'::jsonb)
    into res from rows r;
  -- someone in a seat sees money only when the owner has switched that on
  if not public.sales_money(p_ws) then
    select coalesce(jsonb_agg(x - 'contracted' - 'collected' - 'refunds' - 'pipeline'), '[]'::jsonb)
      into res from jsonb_array_elements(res) x;
  end if;
  return jsonb_build_object('from', p_from, 'to', p_to, 'by', p_by, 'tz', zone, 'rows', res);
end;
$$;

-- An enquiry from the coach's public page, handed over by the server function that serves that page (which has
-- already checked the form, the consent boxes and how often it is asked). Nobody signed in can call this: it
-- is the service role's alone. The same person (the same email or phone) is the same lead: a second enquiry
-- is written on the lead they already are, and where they first came from is kept for good.
--   p: first, last, email, phone, note, src (a word from the app's list, 'page' when no link said), tag (the
--      link's own code), heard (how they say they heard), by (who they say sent them), utm { source, campaign },
--      v (the form's version), consent (what they agreed to, as the page recorded it), tz, form (the code of
--      the form or download they came through), answers (up to five { q, a } the page's own form asked)
create function public.sales_lead_inbound(p_ws uuid, p jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  l public.coach_leads;
  first_ text := left(btrim(coalesce(p ->> 'first', '')), 40);
  last_ text := left(btrim(coalesce(p ->> 'last', '')), 40);
  email_ text := lower(left(btrim(coalesce(p ->> 'email', '')), 120));
  phone_ text := left(btrim(coalesce(p ->> 'phone', '')), 24);
  note_ text := left(btrim(coalesce(p ->> 'note', '')), 800);
  src_ text := coalesce(nullif(left(regexp_replace(lower(coalesce(p ->> 'src', '')), '[^a-z0-9_]', '', 'g'), 24), ''), 'page');
  tag_ text := left(regexp_replace(coalesce(p ->> 'tag', ''), '[^A-Za-z0-9_.-]', '', 'g'), 40);
  heard_ text := left(btrim(coalesce(p ->> 'heard', '')), 40);
  by_ text := left(btrim(coalesce(p ->> 'by', '')), 80);
  utm_ jsonb := jsonb_strip_nulls(jsonb_build_object(
    'source', nullif(left(btrim(coalesce(p #>> '{utm,source}', '')), 60), ''),
    'campaign', nullif(left(btrim(coalesce(p #>> '{utm,campaign}', '')), 60), '')));
  consent_ jsonb := jsonb_build_object('at', now(), 'what', 'page', 'v', left(coalesce(p ->> 'v', ''), 16));
  form_ text := left(regexp_replace(coalesce(p ->> 'form', ''), '[^A-Za-z0-9_.-]', '', 'g'), 40);
  answers_ jsonb;
  same uuid;
  again boolean := false;
begin
  if p_ws is null or not exists (select 1 from auth.users u where u.id = p_ws) then raise exception 'not_found'; end if;
  if first_ = '' then raise exception 'no_name'; end if;
  if email_ !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'no_email'; end if;
  -- what they agreed to, as the page wrote it down, while it is small enough to keep
  if jsonb_typeof(p -> 'consent') = 'object' and pg_column_size(p -> 'consent') <= 1200 then
    consent_ := consent_ || jsonb_build_object('said', p -> 'consent');
  end if;
  -- what the page's own form asked, cut to five short answers; anything shaped another way is left out
  if jsonb_typeof(p -> 'answers') = 'array' then
    select jsonb_agg(jsonb_build_object('q', left(btrim(x ->> 'q'), 120), 'a', left(btrim(x ->> 'a'), 400)) order by i)
      into answers_
      from (select x, i from jsonb_array_elements(p -> 'answers') with ordinality as t(x, i)
             where jsonb_typeof(x) = 'object' and btrim(coalesce(x ->> 'q', '')) <> '' and btrim(coalesce(x ->> 'a', '')) <> ''
             order by i limit 5) y;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sales:' || p_ws::text, 0));
  same := public.sales_same(p_ws, email_, phone_, '');
  if same is not null then
    again := true;
    update public.coach_leads
       set phone = case when phone = '' then phone_ else phone end,
           last = case when last = '' then last_ else last end,
           tz = case when tz = '' then left(coalesce(p ->> 'tz', ''), 40) else tz end,
           src = case when src = '' then src_ else src end,
           src_tag = case when src = '' and src_tag = '' then tag_ else src_tag end,
           consent = consent || jsonb_build_object('page', consent_)
     where id = same returning * into l;
  else
    insert into public.coach_leads (ws, first, last, email, phone, tz, src, src_tag, stage, kind, consent)
      values (p_ws, first_, last_, email_, phone_, left(coalesce(p ->> 'tz', ''), 40), src_, tag_,
        public.sales_stage_of(p_ws, 'new'), 'new', jsonb_build_object('page', consent_))
      returning * into l;
    insert into public.coach_lead_events (lead_id, ws, by, kind, body)
      values (l.id, l.ws, null, 'created', jsonb_build_object('how', 'page', 'src', src_));
  end if;
  update public.coach_leads
     set last_at = now(), last_dir = 'them', last_line = left(coalesce(nullif(note_, ''), 'Asked about coaching'), 140)
   where id = l.id;
  insert into public.coach_lead_events (lead_id, ws, by, kind, body)
    values (l.id, l.ws, null, 'enquiry', jsonb_strip_nulls(jsonb_build_object(
      't', nullif(note_, ''), 'heard', nullif(heard_, ''), 'by', nullif(by_, ''),
      'src', case when again then src_ end, 'tag', case when again then nullif(tag_, '') end,
      'utm', case when utm_ <> '{}'::jsonb then utm_ end, 'again', case when again then true end,
      'form', nullif(form_, ''), 'answers', answers_)));
  return l.id;
end;
$$;
revoke all on function public.sales_lead_inbound(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.sales_lead_inbound(uuid, jsonb) to service_role;

do $$
declare
  f text;
begin
  foreach f in array array[
    'sales_home()', 'sales_settings_save(jsonb)', 'sales_leads(uuid)', 'sales_lead(uuid, timestamptz)',
    'sales_lead_save(uuid, uuid, jsonb)', 'sales_lead_assign(uuid, uuid, uuid)', 'sales_lead_move(uuid, text, jsonb)',
    'sales_lead_log(uuid, text, jsonb)', 'sales_event_edit(bigint, text)', 'sales_lead_pin(uuid, bigint)',
    'sales_task_save(uuid, uuid, jsonb)', 'sales_task_done(uuid, boolean)', 'sales_lead_delete(uuid)',
    'sales_carry(jsonb)', 'sales_lead_invited(uuid, text)', 'sales_figures(uuid, date, date, text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array[
    'sales_default_stages()', 'sales_stages_ok(jsonb)', 'sales_phone_key(text)', 'sales_ig_key(text)', 'sales_tags(jsonb)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
  end loop;
end;
$$;
