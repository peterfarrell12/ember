-- Connections: the tools a coach already uses for sales and marketing (Peter's request, 22 December 2026: "we
-- need to integrate with almost everything so that it's an easy transfer over").
--
-- A tool sends what happens in it (a booking, a form's answers, a new contact) to an address of the coach's:
--   <project>/functions/v1/connect/in/<key>
-- The `connect` server function reads each tool's own shape and hands one plain account of it to
-- coach_connect_take, which makes the lead through sales_lead_inbound and, for a booking, the call through
-- sales_call_make. The addresses are rows of coach_hooks (20270504100000), now with the tool they are for and how the
-- last send went. The key is what lets a send in, so this does not wait for the switch that opens coaches' pages to
-- the public; the older address on the site (/_in/<key>, coach_hook_take) is unchanged.
-- Nothing of a tool's own key or password is ever kept: connect_make_for hands an address to the server function,
-- which uses the coach's key once and forgets it.

alter table public.coach_hooks
  add column tool text not null default '' check (tool ~ '^[a-z]{0,16}$'),
  -- how the last send that could not be used failed, in a word, and when; empty once one works again
  add column last_err text not null default '' check (char_length(last_err) <= 24),
  add column err_at timestamptz,
  -- a test from the tool arrived (nobody was added)
  add column tested_at timestamptz,
  -- the last sends' own ids, so a tool that sends the same thing twice adds it once
  add column seen text[] not null default '{}',
  -- bookings that were called off or moved to another id: one of these arriving late or twice changes nothing
  add column past text[] not null default '{}';
-- one address a tool; the ones a coach names themselves (Zapier, Make, anything else) are `other`
create unique index coach_hooks_tool on public.coach_hooks (coach_id, tool) where tool not in ('', 'other');

-- a call booked in another app carries that app's own id for the booking
alter table public.coach_calls add column ext text check (char_length(ext) between 1 and 200);
create unique index coach_calls_ext on public.coach_calls (ws, ext) where ext is not null;

create function public.connect_tools() returns text[]
  language sql immutable set search_path = ''
as $$
  select array['calendly', 'calcom', 'tally', 'typeform', 'jotform', 'gforms', 'ghl', 'manychat', 'other'];
$$;

-- An address for a tool: the key is answered once. Asking again for the same tool gives a new key and stops the old.
-- The server function brings a key of its own for Calendly (p_key), already accepted there, so that being turned away
-- by Calendly never stops an address that works.
create function public.connect_make_for(p_user uuid, p_tool text, p_label text, p_key text default null) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  key text := coalesce(p_key, encode(extensions.gen_random_bytes(18), 'hex'));
  hash text := encode(extensions.digest(key, 'sha256'), 'hex');
  lb text := left(btrim(coalesce(p_label, '')), 40);
  h public.coach_hooks;
begin
  if p_user is null then raise exception 'not_signed_in'; end if;
  if key !~ '^[0-9a-f]{36}$' then raise exception 'bad_key'; end if;
  if not (coalesce(p_tool, '') = any (public.connect_tools())) then raise exception 'bad_tool'; end if;
  if lb = '' then raise exception 'no_label'; end if;
  perform pg_advisory_xact_lock(hashtextextended('hooks:' || p_user::text, 0));
  if p_tool <> 'other' then
    update public.coach_hooks x
       set key_hash = hash, label = lb, made_at = now(), last_err = '', err_at = null, tested_at = null
     where x.coach_id = p_user and x.tool = p_tool returning * into h;
  elsif (select count(*) from public.coach_hooks x where x.coach_id = p_user and x.tool in ('', 'other')) >= 5 then
    raise exception 'too_many';
  end if;
  if h.id is null then
    insert into public.coach_hooks (coach_id, tool, label, key_hash) values (p_user, p_tool, lb, hash) returning * into h;
  end if;
  return jsonb_build_object('id', h.id, 'tool', h.tool, 'label', h.label, 'key', key, 'made_at', h.made_at,
    'last_at', h.last_at, 'n', h.n);
end;
$$;
create function public.connect_make(p_tool text, p_label text) returns jsonb
  language sql security definer set search_path = ''
as $$
  select public.connect_make_for((select auth.uid()), p_tool, p_label);
$$;

-- The coach's connections: never the key or its hash, and never who was sent
create function public.connect_list() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'tool', h.tool, 'label', h.label, 'made_at', h.made_at,
           'last_at', h.last_at, 'n', h.n, 'err', h.last_err, 'err_at', h.err_at, 'tested_at', h.tested_at)
           order by h.made_at), '[]'::jsonb)
    from public.coach_hooks h where h.coach_id = (select auth.uid());
$$;

-- The older way to an address (a copy of the app from before this) counts only the ones a coach names themselves
create or replace function public.mkt_hook_make(p_label text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  key text := encode(extensions.gen_random_bytes(18), 'hex');
  lb text := left(btrim(coalesce(p_label, '')), 40);
  h public.coach_hooks;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if lb = '' then raise exception 'no_label'; end if;
  perform pg_advisory_xact_lock(hashtextextended('hooks:' || me::text, 0));
  if (select count(*) from public.coach_hooks x where x.coach_id = me and x.tool in ('', 'other')) >= 5 then raise exception 'too_many'; end if;
  insert into public.coach_hooks (coach_id, label, key_hash)
    values (me, lb, encode(extensions.digest(key, 'sha256'), 'hex')) returning * into h;
  return jsonb_build_object('id', h.id, 'label', h.label, 'key', key, 'made_at', h.made_at);
end;
$$;

-- Reading from a tool with the person's own key: so many requests an hour. Not held to ai_is_coach, which someone who
-- has only just started (no page, no client, no starter kit yet) does not pass, and they are who this is for.
create function public.connect_may(p_user uuid) returns boolean
  language sql security definer set search_path = ''
as $$
  select public.coach_page_limit('cp:' || p_user::text, interval '1 hour', 300);
$$;

-- Someone who comes in from outside (first written in 20270102100000): now also takes an Instagram name, and,
-- only where the caller says so, someone with no email but a phone number or an Instagram name.
create or replace function public.sales_lead_inbound(p_ws uuid, p jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  l public.coach_leads;
  first_ text := left(btrim(coalesce(p ->> 'first', '')), 40);
  last_ text := left(btrim(coalesce(p ->> 'last', '')), 40);
  email_ text := lower(left(btrim(coalesce(p ->> 'email', '')), 120));
  phone_ text := left(btrim(coalesce(p ->> 'phone', '')), 24);
  ig_ text := left(public.sales_ig_key(p ->> 'ig'), 40);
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
  -- a connected tool may know only a phone number or an Instagram name (p.any); everyone else gives an email
  if email_ !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    if coalesce(p ->> 'any', '') <> 'true' or email_ <> '' or (public.sales_phone_key(phone_) = '' and ig_ = '') then
      raise exception 'no_email';
    end if;
  end if;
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
  same := public.sales_same(p_ws, email_, phone_, ig_);
  if same is not null then
    again := true;
    update public.coach_leads
       set phone = case when phone = '' then phone_ else phone end,
           email = case when email = '' then email_ else email end,
           ig = case when ig = '' then ig_ else ig end,
           last = case when last = '' then last_ else last end,
           tz = case when tz = '' then left(coalesce(p ->> 'tz', ''), 40) else tz end,
           src = case when src = '' then src_ else src end,
           src_tag = case when src = '' and src_tag = '' then tag_ else src_tag end,
           consent = consent || jsonb_build_object('page', consent_)
     where id = same returning * into l;
  else
    insert into public.coach_leads (ws, first, last, email, phone, ig, tz, src, src_tag, stage, kind, consent)
      values (p_ws, first_, last_, email_, phone_, ig_, left(coalesce(p ->> 'tz', ''), 40), src_, tag_,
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

-- As it was in 20270207100000 and after, but silent about a booking made in another app
create or replace function public.sales_on_enquiry() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  e text;
  slug text;
  u uuid;
  dl boolean;
begin
  if new.kind <> 'enquiry' then return new; end if;
  -- a booking made in another app: that app has written to them, and the call itself tells the coach
  if new.body ->> 'form' = 'booked-elsewhere' then return new; end if;
  select * into l from public.coach_leads x where x.id = new.lead_id;
  if l.id is null then return new; end if;
  -- someone who took a download from the coach's page is sent that download by the page itself (kind
  -- 'magnet'), so no second email goes from here
  dl := coalesce(new.body ->> 'src', l.src) = 'download';
  if coalesce(new.body ->> 'again', '') <> 'true' then
    for u in select distinct x from unnest(array[l.setter, l.ws]) x where x is not null loop
      perform public.push_add(u, 'sale_lead', 'sle:' || l.id, public.push_first(l.first, 'Someone'),
        case when dl then 'Took your download' else 'Asked about coaching' end, 'sl:' || l.id, 'sle:' || l.id);
    end loop;
  end if;
  e := public.email_clean(l.email);
  if e is not null and not dl and public.sales_mail_on(l.ws) then
    select g.slug into slug from public.coach_pages g where g.coach_id = l.ws;
    perform public.email_add(l.ws, 'enquiry', e, jsonb_strip_nulls(jsonb_build_object('first', l.first,
        'coach', (select g.name from public.coach_pages g where g.coach_id = l.ws),
        'link', case when slug is not null then 'https://embertrain.com/' || slug end)),
      jsonb_build_object('lead', l.id));
  end if;
  return new;
exception when others then
  raise warning 'sales_on_enquiry: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.sales_on_enquiry() from public, anon, authenticated;
-- As it was, but Ember emails nobody about a call another app booked
create or replace function public.sales_on_call() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  c public.coach_calls := new;
  e text;
  v jsonb;
  u uuid;
  mail boolean;
begin
  select * into l from public.coach_leads x where x.id = new.lead_id;
  e := public.email_clean(l.email);
  -- a call booked in another app is that app's to confirm and remind about: Ember emails nobody about it
  mail := e is not null and not (new.type = any (public.connect_tools())) and public.sales_mail_on(new.ws);

  if tg_op = 'INSERT' then
    if new.cancelled_at is not null or new.starts_at <= now() then return new; end if;
    update public.coach_calls set mail_hash = encode(sha256(convert_to(public.sales_mail_key(new.id), 'UTF8')), 'hex')
     where id = new.id;
    for u in select public.sales_call_people(new) loop
      if u is distinct from new.booked_by then
        perform public.push_add(u, 'sale_call', 'scb:' || new.id, public.push_first(l.first, 'Someone'),
          'Booked a call', 'slc', 'scb:' || new.id);
      end if;
    end loop;
    perform public.sales_call_pushes(new);
    if mail then
      v := public.sales_call_vars(new);
      perform public.email_add(new.ws, 'call_booked', e, v, to_jsonb('call:' || new.id || ':booked'));
      perform public.sales_call_remind(new, e, v);
    end if;
    return new;
  end if;

  -- called off
  if old.cancelled_at is null and new.cancelled_at is not null then
    perform public.sales_call_unpush(new.id);
    perform public.sales_call_unmail(new.id, true);
    if mail and new.starts_at > now() then
      perform public.email_add(new.ws, 'call_cancelled', e, public.sales_call_vars(new),
        to_jsonb('call:' || new.id || ':off'));
    end if;
    return new;
  end if;
  -- how it went has been said: nothing more is owed about it
  if old.outcome is null and new.outcome is not null then
    perform public.sales_call_unpush(new.id);
    perform public.sales_call_unmail(new.id, false);
    return new;
  end if;
  -- moved
  if new.starts_at is distinct from old.starts_at and new.cancelled_at is null and new.outcome is null then
    perform public.sales_call_unpush(new.id);
    perform public.sales_call_unmail(new.id, false);
    perform public.sales_call_pushes(new);
    if mail and new.starts_at > now() then
      v := public.sales_call_vars(new);
      perform public.email_add(new.ws, 'call_moved', e, v,
        to_jsonb('call:' || new.id || ':moved:' || floor(extract(epoch from new.starts_at))::bigint::text));
      perform public.sales_call_remind(new, e, v);
    end if;
  end if;
  return new;
exception when others then
  raise warning 'sales_on_call: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.sales_on_call() from public, anon, authenticated;
-- a call that is on again puts them back where a booked call puts them (calling it off had moved them on)
create function public.connect_booked(p_lead uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  to_ text;
begin
  select * into l from public.coach_leads x where x.id = p_lead;
  to_ := public.sales_stage_of(l.ws, 'booked');
  if to_ is null or l.kind not in ('new', 'working', 'nurture', 'lost') then return; end if;
  update public.coach_leads set stage = to_, kind = 'booked', stage_at = now(), back_on = null, lost_reason = '',
         lost_note = '', noshow = false where id = l.id;
  perform public.sales_event(l.id, l.ws, 'stage', jsonb_build_object('from', l.stage, 'to', to_, 'fk', l.kind, 'tk', 'booked'));
end;
$$;

-- Whether what somebody wrote says something about their health. Narrower than coach_hook_health, which reads a
-- question: "lose weight" is a goal, and is why the coach asked.
create function public.connect_health_said(p_a text) returns boolean
  language sql immutable set search_path = ''
as $$
  select coalesce(p_a, '') ~* '(diabet|asthma|pregnan|epilep|arthrit|cancer|thyroid|hernia|sciatic|fibromyalg|endometrio|\mpcos\M|\mibs\M|crohn|coeliac|celiac|\mhiv\M|\mcopd\M|\madhd\M|autis|bipolar|anorex|bulimi|menopaus|postpartum|post-?natal|miscarriage|diagnos|disease|illness|disorder|disabil|surgery|\moperation\M|medication|medicine|medical|\mmeds\M|prescri|depress|anxiety|mental health|allerg|injur|tendonit|tendinit|fractur|\mtorn\M|slipped dis[ck]|chronic|blood pressure|cholesterol|heart (attack|condition|problem|failure|issue)|\mstroke\M|\mpains?\M|painful|(bad|sore|dodgy|weak|sprained|broken) (back|knees?|shoulders?|hips?|neck|ankles?|wrists?|elbows?|heart)|\mphysio|\m(my|the|a) (gp|doctor)\M)';
$$;

-- Called only by the `connect` server function. p is one plain account of what a tool sent:
--   k: 'lead' | 'booking' | 'cancel' | 'test'; first, last, email, phone, ig, tz, note, answers [{q, a, h}] (h: more of
--   the question's own words, read only to tell whether it asks about health), tags [text],
--   id (this send's own id); a booking also has ext (the tool's id for it), was (the id it replaces, when it was
--   moved), at, mins, name, link, tool (whose booking it is, told by its shape); a cancel has ext and why.
-- Answers { ok, how } or { error }. An error is written on the address, so the coach is told why nothing came in; it is
-- a word, never what was sent. Only `gone` is raised, because there is no address to write it on.
create function public.coach_connect_take(p_key text, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  h public.coach_hooks;
  kind_ text := coalesce(p ->> 'k', 'lead');
  first_ text := left(btrim(regexp_replace(coalesce(p ->> 'first', ''), '\s+', ' ', 'g')), 40);
  last_ text := left(btrim(regexp_replace(coalesce(p ->> 'last', ''), '\s+', ' ', 'g')), 40);
  email_ text := lower(btrim(coalesce(p ->> 'email', '')));
  phone_ text := left(btrim(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+() -]', '', 'g')), 24);
  ig_ text := left(public.sales_ig_key(p ->> 'ig'), 40);
  tz_ text := case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p ->> 'tz')
                   then left(p ->> 'tz', 40) else '' end;
  ext_ text := nullif(left(btrim(coalesce(p ->> 'ext', '')), 200), '');
  was_ text := nullif(left(btrim(coalesce(p ->> 'was', '')), 200), '');
  sent_ text := nullif(left(btrim(coalesce(p ->> 'id', '')), 120), '');
  name_ text := left(coalesce(nullif(btrim(coalesce(p ->> 'name', '')), ''), 'Call'), 60);
  link_ text := case when coalesce(p ->> 'link', '') ~ '^https://[^\s<>"]{4,250}$' then p ->> 'link' end;
  ans jsonb := '[]'::jsonb;
  x jsonb;
  at_ timestamptz;
  mins_ integer;
  tag_ text;
  tool_ text;
  note_ text := btrim(coalesce(p ->> 'note', ''));
  why text := '';
  how text := 'lead';
  lead uuid;
  call_ uuid;
  l public.coach_leads;
  c public.coach_calls;
begin
  select * into h from public.coach_hooks k
   where k.key_hash = encode(extensions.digest(lower(btrim(coalesce(p_key, ''))), 'sha256'), 'hex') for update;
  if h.id is null then raise exception 'gone'; end if;
  if kind_ = 'test' then
    update public.coach_hooks k set tested_at = now(), last_err = '', err_at = null where k.id = h.id;
    return jsonb_build_object('ok', true, 'how', 'test');
  end if;
  if sent_ is not null and sent_ = any (h.seen) then return jsonb_build_object('ok', true, 'how', 'again'); end if;
  if not public.coach_page_limit('h:' || h.id::text, interval '1 hour', 300) then
    return jsonb_build_object('error', 'too_many');
  end if;

  if kind_ in ('booking', 'cancel') and ext_ is not null then
    perform pg_advisory_xact_lock(hashtextextended('sales:' || h.coach_id::text, 0));
    select * into c from public.coach_calls k where k.ws = h.coach_id and k.ext = ext_ for update;
  end if;
  tool_ := case when p ->> 'tool' in ('calendly', 'calcom') then p ->> 'tool' else h.tool end;
  if kind_ = 'cancel' then
    if ext_ is null then
      why := 'unread';
    elsif c.id is null then
      -- a booking from before this was connected: there is nothing here to call off
      how := 'none';
    else
      if c.cancelled_at is null and c.outcome is null then
        perform public.sales_call_drop(c, 'lead', coalesce(p ->> 'why', ''));
      end if;
      how := 'off';
    end if;
  else
    if kind_ = 'booking' then
      begin
        at_ := (p ->> 'at')::timestamptz;
        mins_ := least(240, greatest(5, coalesce(round((p ->> 'mins')::numeric)::integer, 30)));
      exception when others then at_ := null;
      end;
      if ext_ is null or at_ is null or at_ > now() + interval '2 years' then why := 'unread'; end if;
      -- the same booking again, or one that was moved: the call that is here follows it
      if why = '' and c.id is null and was_ is not null then
        select * into c from public.coach_calls k where k.ws = h.coach_id and k.ext = was_ for update;
      end if;
      if why = '' and ext_ = any (h.past) then
        how := 'again';
      elsif why = '' and c.id is not null then
        if c.ext is distinct from ext_ then
          update public.coach_calls k set ext = ext_ where k.id = c.id;
        end if;
        if c.outcome is null and (c.starts_at is distinct from at_ or (c.cancelled_at is not null and was_ is not null)) then
          -- the tool may say the old time was called off before it says the new one
          update public.coach_calls k set cancelled_at = null, cancelled_by = '', mins = mins_,
                 body = case when link_ is null then k.body else k.body || jsonb_build_object('link', link_) end
           where k.id = c.id returning * into c;
          perform public.sales_call_shift(c, at_, 'lead');
          perform public.connect_booked(c.lead_id);
          how := 'moved';
        else
          how := 'again';
        end if;
      end if;
    end if;

    if why = '' and how = 'lead' then
      -- a name is needed to list someone: with none given, the start of their email or their Instagram name stands in
      if first_ = '' then first_ := left(coalesce(nullif(split_part(email_, '@', 1), ''), ig_), 40); end if;
      if first_ ~* '(https?:|www\.|://|<|>)' or last_ ~* '(https?:|www\.|://|<|>)' then why := 'bad_name'; end if;
      if email_ <> '' and (email_ !~ '^[^@\s<>",;:()\\]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
          or char_length(email_) > 120) then
        email_ := '';
      end if;
      if why = '' and email_ = '' and ig_ = '' and public.sales_phone_key(phone_) = '' then why := 'no_contact'; end if;
      if why = '' and first_ = '' then why := 'no_name'; end if;
    end if;
    -- a coach's own client booking their next call in the same tool is not somebody new; the call stays in that tool
    if why = '' and how = 'lead' and kind_ = 'booking' and email_ <> ''
       and public.sales_same(h.coach_id, email_, phone_, ig_) is null
       and exists (select 1 from public.coach_links k join auth.users u on u.id = k.client_id
                    where k.coach_id = h.coach_id and k.status in ('active', 'paused') and lower(u.email) = email_) then
      how := 'client';
    end if;
    if why = '' and how = 'lead' then
      -- a note is whatever was typed: one about health is left out whole
      if public.connect_health_said(note_) then note_ := ''; end if;
      if jsonb_typeof(p -> 'answers') = 'array' then
        for x in select y from jsonb_array_elements(p -> 'answers') y limit 40 loop
          if jsonb_typeof(x) = 'object' and btrim(coalesce(x ->> 'q', '')) <> '' and btrim(coalesce(x ->> 'a', '')) <> ''
             and not public.coach_hook_health((x ->> 'q') || ' ' || coalesce(x ->> 'h', ''))
             and not public.connect_health_said(x ->> 'a') and jsonb_array_length(ans) < 5 then
            ans := ans || jsonb_build_array(jsonb_build_object('q', left(btrim(x ->> 'q'), 120), 'a', left(btrim(x ->> 'a'), 400)));
          end if;
        end loop;
      end if;
      tag_ := 'app-' || left(btrim(regexp_replace(lower(case when h.tool in ('', 'other') then h.label else h.tool end),
                '[^a-z0-9]+', '-', 'g'), '-'), 30);
      lead := public.sales_lead_inbound(h.coach_id, jsonb_strip_nulls(jsonb_build_object(
        'any', true, 'first', first_, 'last', last_, 'email', email_, 'phone', nullif(phone_, ''), 'ig', nullif(ig_, ''),
        'tz', nullif(tz_, ''), 'src', case when p ->> 'src' in ('ig', 'fb', 'wa') then p ->> 'src' else 'other' end,
        'tag', tag_, 'v', 'connect-1', 'form', case when kind_ = 'booking' then 'booked-elsewhere' else tag_ end,
        'note', left(coalesce(nullif(note_, ''),
                  case when kind_ = 'booking' then 'Booked on ' else 'Sent from ' end || h.label), 800),
        'answers', case when jsonb_array_length(ans) > 0 then ans end,
        'consent', jsonb_build_object('reply', true, 'how', 'another app', 'hook', h.label, 'at', now()))));
      select * into l from public.coach_leads k where k.id = lead;
      if jsonb_typeof(p -> 'tags') = 'array' and jsonb_array_length(p -> 'tags') > 0 then
        update public.coach_leads k
           -- the coach's own come first, so what a tool adds never pushes one out
           set tags = (select coalesce(array_agg(s.t order by s.i), '{}') from (select u.t, min(u.i) as i from
                 unnest(k.tags || public.sales_tags(p -> 'tags')) with ordinality u(t, i) group by u.t order by 2 limit 8) s)
         where k.id = lead;
      end if;
      if kind_ = 'booking' then
        call_ := public.sales_call_make(l,
          jsonb_build_object('id', tool_, 'n', name_, 'mins', mins_, 'before', 0, 'after', 0, 'where', '', 'link', link_),
          at_, 'lead', null, tz_, null, link_);
        update public.coach_calls k set ext = ext_ where k.id = call_;
        how := 'booked';
      end if;
    end if;
  end if;

  if why <> '' then
    update public.coach_hooks k set last_err = why, err_at = now() where k.id = h.id;
    return jsonb_build_object('error', why);
  end if;
  update public.coach_hooks k
     set n = k.n + case when how in ('lead', 'booked') then 1 else 0 end, last_at = now(), last_err = '', err_at = null,
         seen = case when sent_ is null then k.seen else (array_prepend(sent_, k.seen))[1:50] end,
         past = case when kind_ = 'cancel' and not ext_ = any (k.past) then (array_prepend(ext_, k.past))[1:300]
                     when kind_ = 'booking' and was_ is not null and not was_ = any (k.past)
                       then (array_prepend(was_, k.past))[1:300]
                     else k.past end
   where k.id = h.id;
  return jsonb_build_object('ok', true, 'how', how);
end;
$$;

revoke all on function public.connect_tools() from public, anon;
revoke all on function public.connect_make(text, text) from public, anon;
revoke all on function public.connect_list() from public, anon;
grant execute on function public.connect_tools() to authenticated;
grant execute on function public.connect_make(text, text) to authenticated;
grant execute on function public.connect_list() to authenticated;
revoke all on function public.connect_make_for(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.connect_may(uuid) from public, anon, authenticated;
revoke all on function public.connect_health_said(text) from public, anon, authenticated;
revoke all on function public.connect_booked(uuid) from public, anon, authenticated;
revoke all on function public.coach_connect_take(text, jsonb) from public, anon, authenticated;
grant execute on function public.connect_make_for(uuid, text, text, text) to service_role;
grant execute on function public.connect_may(uuid) to service_role;
grant execute on function public.coach_connect_take(text, jsonb) to service_role;
