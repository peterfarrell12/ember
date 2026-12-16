-- Sales: what a lead is emailed about their own enquiry and booking, and what the team is notified of.
--
-- Emails (account stream, fixed words; supabase/functions/_shared/mail-layouts.js):
--   enquiry          "we got your message", once a lead
--   call_booked      a call booked, with the link to move or cancel it
--   call_reminder    the day before and an hour before, each left out when the booking is closer than that
--   call_moved       the new time
--   call_cancelled   that it is off
-- Every one goes through email_add, so nothing is queued until email is switched on, and nothing here is
-- queued until Ember's own switch for the lead's side (`sales_public`) is on and the workspace has not
-- switched booking emails off (settings body `calls.mail` false). A call moved or called off takes back the
-- reminders still waiting. A booking never fails because an email or a notification could not be queued.
--
-- Notifications (kinds sale_call and sale_lead): a first name and the kind of thing only.
--   a call booked (to whoever holds the lead, never to the person who booked it)
--   a call in 15 minutes
--   ten minutes past a call's start with nothing said about it: "Did they show?"
--   someone new asks about coaching
--
-- The link in an email is a key of its own: coach_calls.key_hash is the link shown once to whoever booked,
-- and only its hash is kept, so an email could not repeat it. mail_hash is the hash of a second key that the
-- database can work out again (an HMAC of the call's id under a secret nobody reads), so the booked email,
-- the reminders and a moved call's email all carry the same working link.

alter table public.coach_calls add column mail_hash text;
create unique index coach_calls_mail_key on public.coach_calls (mail_hash) where mail_hash is not null;

create table public.sales_mail_secret (
  one boolean primary key default true check (one),
  k   bytea not null
);
alter table public.sales_mail_secret enable row level security;
revoke all on public.sales_mail_secret from anon, authenticated;
insert into public.sales_mail_secret (k) values (extensions.gen_random_bytes(32));

create function public.sales_mail_key(p_call uuid) returns text
  language sql stable security definer set search_path = ''
as $$
  select left(encode(extensions.hmac(convert_to(p_call::text, 'UTF8'), s.k, 'sha256'), 'hex'), 36)
    from public.sales_mail_secret s;
$$;
revoke all on function public.sales_mail_key(uuid) from public, anon, authenticated;

-- the call a key opens: the link shown once at booking, or the one in an email
create function public.sales_call_by_key(p_key text) returns uuid
  language sql stable security definer set search_path = ''
as $$
  select x.id from public.coach_calls x
   where char_length(coalesce(p_key, '')) >= 20
     and (x.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
       or x.mail_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex'))
   limit 1;
$$;
revoke all on function public.sales_call_by_key(text) from public, anon, authenticated;

create or replace function public.sales_pub_call(p_key text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coach_calls;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into c from public.coach_calls x where x.id = public.sales_call_by_key(p_key);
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

create or replace function public.sales_pub_call_times(p_key text, p_from date, p_to date) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coach_calls;
begin
  if not public.sales_pub_live() then return '[]'::jsonb; end if;
  select * into c from public.coach_calls x where x.id = public.sales_call_by_key(p_key);
  if c.id is null or c.cancelled_at is not null or c.outcome is not null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(s order by s)
                     from public.sales_open_times(c.ws, c.type, p_from, least(p_to, p_from + 31), c.id) s), '[]'::jsonb);
end;
$$;

create or replace function public.sales_pub_move(p_key text, p_at timestamptz) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  tz text;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into c from public.coach_calls x where x.id = public.sales_call_by_key(p_key) for update;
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

create or replace function public.sales_pub_cancel(p_key text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into c from public.coach_calls x where x.id = public.sales_call_by_key(p_key) for update;
  if c.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if c.cancelled_at is not null then return jsonb_build_object('ok', true); end if;
  if c.outcome is not null or c.starts_at < now() then return jsonb_build_object('error', 'closed'); end if;
  perform public.sales_call_drop(c, 'lead', '');
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- the kinds ----------
insert into public.email_kind_list (kind, stream) values
  ('enquiry', 'account'),
  ('call_booked', 'account'),
  ('call_reminder', 'account'),
  ('call_moved', 'account'),
  ('call_cancelled', 'account')
on conflict (kind) do nothing;

insert into public.push_kind_list (k, who) values ('sale_call', 'coach') on conflict do nothing;
insert into public.push_kind_list (k, who) values ('sale_lead', 'coach') on conflict do nothing;

-- ---------- when a lead is emailed ----------
-- Ember's switch for the lead's side, and the workspace has not said no
create function public.sales_mail_on(p_ws uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select public.sales_pub_live()
     and coalesce(public.sales_settings(p_ws) #>> '{calls,mail}', '') <> 'false';
$$;
revoke all on function public.sales_mail_on(uuid) from public, anon, authenticated;

-- what every email about a call says: names, the time in the lead's own time zone, where, and the link
create function public.sales_call_vars(c public.coach_calls) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  tz text := public.sales_tz(coalesce(nullif(c.lead_tz, ''), public.sales_settings(c.ws) #>> '{calls,tz}'));
  at_ timestamp := c.starts_at at time zone tz;
begin
  return jsonb_strip_nulls(jsonb_build_object(
    'first', (select l.first from public.coach_leads l where l.id = c.lead_id),
    'coach', (select g.name from public.coach_pages g where g.coach_id = c.ws),
    'n', coalesce(c.body ->> 'n', 'Call'),
    'when', btrim(to_char(at_, 'FMDay')) || ' ' || to_char(at_, 'FMDD') || ' ' || btrim(to_char(at_, 'FMMonth'))
            || ' at ' || to_char(at_, 'HH24:MI'),
    'tz', tz, 'mins', c.mins,
    'where', nullif(c.body ->> 'where', ''), 'join', nullif(c.body ->> 'link', ''),
    'key', public.sales_mail_key(c.id)));
end;
$$;
revoke all on function public.sales_call_vars(public.coach_calls) from public, anon, authenticated;

-- the reminders still waiting for a call are taken back
create function public.sales_call_unmail(p_call uuid, p_all boolean) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.email_queue q
   where q.state = 'queued' and q.kind in ('call_reminder', 'call_booked', 'call_moved')
     and (p_all or q.kind = 'call_reminder')
     and q.ref like '"call:' || p_call::text || ':%';
$$;
revoke all on function public.sales_call_unmail(uuid, boolean) from public, anon, authenticated;

create function public.sales_call_remind(c public.coach_calls, p_to text, v jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  ep text := floor(extract(epoch from c.starts_at))::bigint::text;
begin
  -- the day before, unless the call was booked inside two days of it
  if c.starts_at - interval '24 hours' > now() + interval '1 hour' then
    perform public.email_add(c.ws, 'call_reminder', p_to, v || jsonb_build_object('lead', 'day'),
      to_jsonb('call:' || c.id || ':r24:' || ep), c.starts_at - interval '24 hours');
  end if;
  -- an hour before, unless it was booked inside that hour
  if c.starts_at - interval '1 hour' > now() + interval '10 minutes' then
    perform public.email_add(c.ws, 'call_reminder', p_to, v || jsonb_build_object('lead', 'hour'),
      to_jsonb('call:' || c.id || ':r1:' || ep), c.starts_at - interval '1 hour');
  end if;
end;
$$;
revoke all on function public.sales_call_remind(public.coach_calls, text, jsonb) from public, anon, authenticated;

-- who is told about a call: whoever takes it, whoever set it, and the owner
create function public.sales_call_people(c public.coach_calls) returns setof uuid
  language sql stable security definer set search_path = ''
as $$
  select distinct u from unnest(array[c.closer, c.setter, c.ws]) u where u is not null;
$$;
revoke all on function public.sales_call_people(public.coach_calls) from public, anon, authenticated;

-- the two notifications that wait for a call's time: 15 minutes before, and ten minutes past its start
create function public.sales_call_pushes(c public.coach_calls) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  ep text := floor(extract(epoch from c.starts_at))::bigint::text;
  who uuid := coalesce(c.closer, c.setter, c.ws);
  first_ text := public.push_first((select l.first from public.coach_leads l where l.id = c.lead_id), 'Someone');
  tz text := (select p.tz from public.push_prefs p where p.user_id = who);
begin
  if c.starts_at - interval '15 minutes' > now() then
    perform public.push_add(who, 'sale_call', 'scs:' || c.id || ':' || ep, first_,
      'Sales call at ' || public.push_hm(c.starts_at, tz), 'slc', 'scs:' || c.id,
      c.starts_at - interval '15 minutes');
  end if;
  if c.starts_at + interval '10 minutes' > now() then
    perform public.push_add(who, 'sale_call', 'scn:' || c.id || ':' || ep, first_,
      'Did they show? Say how the call went', 'slc', 'scn:' || c.id, c.starts_at + interval '10 minutes');
  end if;
end;
$$;
revoke all on function public.sales_call_pushes(public.coach_calls) from public, anon, authenticated;

create function public.sales_call_unpush(p_call uuid) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.push_queue q
   where q.sent_at is null and q.kind = 'sale_call'
     and (q.key like 'scs:' || p_call::text || ':%' or q.key like 'scn:' || p_call::text || ':%');
$$;
revoke all on function public.sales_call_unpush(uuid) from public, anon, authenticated;

create function public.sales_on_call() returns trigger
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
  mail := e is not null and public.sales_mail_on(new.ws);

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
create trigger sales_on_call after insert or update of starts_at, cancelled_at, outcome on public.coach_calls
  for each row execute function public.sales_on_call();

-- someone asks about coaching: one email to them, once a lead, and a notification to whoever holds them.
-- The coach's own web page queues the same email with the same ref, so only one ever goes.
create function public.sales_on_enquiry() returns trigger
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
create trigger sales_on_enquiry after insert on public.coach_lead_events
  for each row execute function public.sales_on_enquiry();

-- ---------- what keeps the lead's side off: for an Ember admin to read ----------
-- Each line is a switch or a key and whether it is in place. Nothing here names a coach or a lead.
create function public.sales_admin_state() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not exists (select 1 from public.ember_admins a where a.user_id = me) then
    raise exception 'not_allowed';
  end if;
  return jsonb_build_object(
    'pub', public.sales_pub_live(),
    'email', public.email_on(),
    'pages', coalesce((select (s.value)::text = 'true' from public.ember_settings s where s.key = 'pages_public'), false),
    'booking', (select count(*) from public.coach_sales_settings s where s.body #>> '{pub,on}' = 'true'),
    'waiting', (select count(*) from public.email_queue q where q.state = 'queued'
                 and q.kind in ('enquiry', 'call_booked', 'call_reminder', 'call_moved', 'call_cancelled')));
end;
$$;
revoke all on function public.sales_admin_state() from public, anon;
grant execute on function public.sales_admin_state() to authenticated;
