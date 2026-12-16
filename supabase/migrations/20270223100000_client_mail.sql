-- Three emails to a coach's client about their own coaching (Clients, Wave A, A4), built SWITCHED OFF.
--
--   checkin_ready   their check-in opened on its day (a row of coach_ck_rounds)
--   coach_replied   their coach answered a check-in
--   msg_waiting     a message from their coach has sat unread for six hours (once a link in three days)
--
-- Each is an account email in fixed words (supabase/functions/_shared/mail-layouts.js): the client's first name,
-- the coach's name and a link into the app. Never a figure, an answer, a word of a message or anything about
-- health. They go through email_add, so every lock of the email area holds, and three more of their own:
--   * ember_settings 'client_mail' is false until the owner sets it true (whether clients are emailed, and in
--     which words, is his decision);
--   * the client has not switched them off (coach_links.mail_off, written only by the client through
--     coach_client_mail_set; the switch is under Settings, Your coach);
--   * the link is active, and is not a coach's link to themselves.
-- A sample client and a client kept by hand have no link, so they are never emailed.

insert into public.email_kind_list (kind, stream) values
  ('checkin_ready', 'account'),
  ('coach_replied', 'account'),
  ('msg_waiting', 'account')
on conflict (kind) do nothing;

insert into public.ember_settings (key, value) values ('client_mail', 'false'::jsonb) on conflict (key) do nothing;

alter table public.coach_links add column mail_off boolean not null default false;

create function public.client_mail_on() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.value = 'true'::jsonb from public.ember_settings s where s.key = 'client_mail'), false);
$$;
revoke all on function public.client_mail_on() from public, anon;
grant execute on function public.client_mail_on() to authenticated, service_role;

-- the client's own switch, for their own active or paused link
create function public.coach_client_mail_set(p_on boolean) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then raise exception 'not_signed_in'; end if;
  update public.coach_links set mail_off = not coalesce(p_on, true)
   where client_id = me and status in ('active', 'paused');
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.coach_client_mail_set(boolean) from public, anon;
grant execute on function public.coach_client_mail_set(boolean) to authenticated;

-- what the client's Settings row needs: whether Ember sends these at all, and their own switch
create function public.coach_client_mail_get() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('on', public.client_mail_on(),
    'mine', coalesce((select not l.mail_off from public.coach_links l
                       where l.client_id = (select auth.uid()) and l.client_id <> l.coach_id
                         and l.status in ('active', 'paused') limit 1), true));
$$;
revoke all on function public.coach_client_mail_get() from public, anon;
grant execute on function public.coach_client_mail_get() to authenticated;

-- one email to the client of a link, or nothing: the caller never fails because of it
create function public.client_mail_add(l public.coach_links, p_kind text, p_ref text, p_at timestamptz default null)
  returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  e text;
begin
  if not public.client_mail_on() then return jsonb_build_object('no', 'client_mail_off'); end if;
  if l.id is null or l.status <> 'active' or l.client_id is null or l.client_id = l.coach_id or l.mail_off then
    return jsonb_build_object('no', 'not_this_link');
  end if;
  select u.email into e from auth.users u where u.id = l.client_id;
  if e is null then return jsonb_build_object('no', 'bad_address'); end if;
  return public.email_add(l.coach_id, p_kind, e,
    jsonb_build_object('first', split_part(btrim(coalesce(l.client_name, '')), ' ', 1), 'coach', left(coalesce(l.coach_name, ''), 60)),
    to_jsonb(p_ref), p_at);
end;
$$;
revoke all on function public.client_mail_add(public.coach_links, text, text, timestamptz) from public, anon, authenticated;

-- a check-in opened on its day
create function public.client_mail_on_round() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
begin
  select * into l from public.coach_links x where x.id = new.link_id;
  perform public.client_mail_add(l, 'checkin_ready', 'ckr:' || new.link_id || ':' || new.week);
  return new;
exception when others then
  raise warning 'client_mail_on_round: %', sqlerrm;
  return new;
end;
$$;
create trigger client_mail_on_round after insert on public.coach_ck_rounds
  for each row execute function public.client_mail_on_round();

-- the coach answered a check-in: once a check-in, the first time a reply is there
create function public.client_mail_on_reply() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
begin
  if new.feedback_at is null or old.feedback_at is not null or new.kind = 'self' then return new; end if;
  select * into l from public.coach_links x where x.id = new.link_id;
  perform public.client_mail_add(l, 'coach_replied', 'ckf:' || new.id);
  return new;
exception when others then
  raise warning 'client_mail_on_reply: %', sqlerrm;
  return new;
end;
$$;
create trigger client_mail_on_reply after update of feedback_at on public.coach_checkins
  for each row execute function public.client_mail_on_reply();

-- a message from the coach, unread for six hours: said once, in the client's own daytime, and not again for
-- that link for three days. A message a rule or a check-in's clock sent is not one to chase.
create function public.client_mail_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
  n integer := 0;
  r jsonb;
  hr integer;
begin
  if not public.client_mail_on() or not public.email_on() then return 0; end if;
  for l in
    select x.* from public.coach_links x
     where x.status = 'active' and x.client_id is not null and x.client_id <> x.coach_id and not x.mail_off
       and exists (
         select 1 from public.coach_messages m
          where m.link_id = x.id and m.sender = x.coach_id and coalesce(m.side, 'coach') = 'coach'
            and coalesce(m.ref ->> 'auto', '') = '' and coalesce(m.ref ->> 'a', '') = ''
            and m.created_at < now() - interval '6 hours' and m.created_at > now() - interval '30 hours'
            and m.created_at > coalesce((select rd.read_at from public.coach_reads rd
                                          where rd.link_id = x.id and rd.user_id = x.client_id), '-infinity'))
       and not exists (
         select 1 from public.email_queue q
          where q.kind = 'msg_waiting' and q.ref like '"msgw:' || x.id::text || ':%'
            and q.created_at > now() - interval '3 days')
  loop
    begin
      hr := extract(hour from now() at time zone coalesce(nullif(l.tz, ''), 'Europe/Dublin'));
    exception when others then
      hr := extract(hour from now() at time zone 'Europe/Dublin');
    end;
    continue when hr < 8 or hr > 20;
    r := public.client_mail_add(l, 'msg_waiting', 'msgw:' || l.id || ':' || to_char(now(), 'YYYY-MM-DD'));
    if r ? 'id' and not (r ? 'again') then n := n + 1; end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.client_mail_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-client-mail', '*/30 * * * *', 'select public.client_mail_tick()');
  end if;
end;
$$;
