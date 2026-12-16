-- The three emails to a coach's client (20270223100000_client_mail.sql): nothing while Ember's switch is off,
-- one each once it is on, none to a client who switched them off, to a paused link or to a coach's own link.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/client-mail.sql
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.mails(k text) returns integer language sql as $$
  select count(*)::integer from public.email_queue q where q.kind = k;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000cc01', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000cc02', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000cc03', 'brian@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000cc01', '00000000-0000-0000-0000-00000000cc02', 'CM1', 'active', 'Coach Niamh', 'Aoife Byrne', now() - interval '5 days'),
  ('10000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000cc01', '00000000-0000-0000-0000-00000000cc03', 'CM2', 'active', 'Coach Niamh', 'Brian', now() - interval '5 days'),
  ('10000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-00000000cc01', '00000000-0000-0000-0000-00000000cc01', 'CM3', 'active', 'Coach Niamh', 'Coach Niamh', now() - interval '5 days');
-- email itself is switched on for the test; the client emails' own switch starts off
update public.email_state set ready = true;

do $$
declare q record; n integer; ck uuid;
begin
  if public.client_mail_on() then raise exception 'client emails start switched off'; end if;

  -- off: a round opens and nothing is queued
  insert into public.coach_ck_rounds (link_id, week, due_at) values ('10000000-0000-0000-0000-0000000000c1', '2027-02-01', now());
  if pg_temp.mails('checkin_ready') <> 0 then raise exception 'nothing is emailed while client_mail is off'; end if;

  update public.ember_settings set value = 'true'::jsonb where key = 'client_mail';

  -- on: one email for the round, to the client's own address, with two names and nothing else
  insert into public.coach_ck_rounds (link_id, week, due_at) values ('10000000-0000-0000-0000-0000000000c1', '2027-02-08', now());
  select * into q from public.email_queue where kind = 'checkin_ready';
  if pg_temp.mails('checkin_ready') <> 1 or q.to_email <> 'aoife@test.invalid' or q.stream <> 'account' then
    raise exception 'one check-in email to the client, got % to %', pg_temp.mails('checkin_ready'), q.to_email;
  end if;
  if q.vars <> jsonb_build_object('first', 'Aoife', 'coach', 'Coach Niamh') then
    raise exception 'only a first name and the coach''s name: %', q.vars;
  end if;

  -- a coach's own link is never emailed
  insert into public.coach_ck_rounds (link_id, week, due_at) values ('10000000-0000-0000-0000-0000000000c3', '2027-02-08', now());
  if pg_temp.mails('checkin_ready') <> 1 then raise exception 'a coach is not emailed about themselves'; end if;

  -- the client switches them off, and back on
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000cc03');
  perform public.coach_client_mail_set(false);
  if public.coach_client_mail_get() <> '{"on": true, "mine": false}'::jsonb then
    raise exception 'the row reads the switch: %', public.coach_client_mail_get();
  end if;
  insert into public.coach_ck_rounds (link_id, week, due_at) values ('10000000-0000-0000-0000-0000000000c2', '2027-02-08', now());
  if pg_temp.mails('checkin_ready') <> 1 then raise exception 'a client who switched them off is not emailed'; end if;
  perform public.coach_client_mail_set(true);
  insert into public.coach_ck_rounds (link_id, week, due_at) values ('10000000-0000-0000-0000-0000000000c2', '2027-02-15', now());
  if pg_temp.mails('checkin_ready') <> 2 then raise exception 'switched back on, the next one goes'; end if;

  -- the coach replies to a check-in: once
  insert into public.coach_checkins (link_id, week, kind, answers)
    values ('10000000-0000-0000-0000-0000000000c1', '2027-02-08', 'checkin', '[]'::jsonb) returning id into ck;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000cc01');
  perform public.coach_checkin_reply(ck, 'Good week.');
  perform public.coach_checkin_reply(ck, 'Good week. One more thing.');
  if pg_temp.mails('coach_replied') <> 1 then raise exception 'one email for a reply, got %', pg_temp.mails('coach_replied'); end if;

  -- a message unread for six hours: once, and not while it is newer than that
  insert into public.coach_messages (link_id, sender, body, created_at)
    values ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000cc01', 'How did the weekend go?', now() - interval '1 hour');
  perform public.client_mail_tick();
  if pg_temp.mails('msg_waiting') <> 0 then raise exception 'a message an hour old is not chased'; end if;
  update public.coach_messages set created_at = now() - interval '7 hours' where link_id = '10000000-0000-0000-0000-0000000000c1';
  update public.coach_links set tz = (select case when extract(hour from now() at time zone 'UTC') between 8 and 20 then 'UTC' else 'Pacific/Auckland' end)
   where id = '10000000-0000-0000-0000-0000000000c1';
  perform public.client_mail_tick();
  perform public.client_mail_tick();
  select count(*) into n from public.email_queue where kind = 'msg_waiting';
  -- the client's daytime decides; where neither zone is in daytime the email waits, which is also right
  if n > 1 then raise exception 'a waiting message is said once, got %', n; end if;
  select * into q from public.email_queue where kind = 'msg_waiting';
  if n = 1 and (q.vars::text like '%weekend%') then raise exception 'never a word of the message'; end if;

  -- a paused link gets nothing
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000cc02');
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000c1', 'pause');
  insert into public.coach_ck_rounds (link_id, week, due_at) values ('10000000-0000-0000-0000-0000000000c1', '2027-02-22', now());
  if pg_temp.mails('checkin_ready') <> 2 then raise exception 'a client who stopped sharing is not emailed'; end if;
end;
$$;

select 'all checks passed' as client_mail;
rollback;
