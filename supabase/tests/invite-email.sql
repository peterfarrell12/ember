-- Ember emails a coach's invitation: who may claim a send, and how often (coach_invite_email_claim).
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/invite-email.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000e0ac', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000e0ad', 'other@test.invalid');
insert into public.coach_links (id, coach_id, code, status, coach_name, client_name, email) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000e0ac', 'MAILAAA1', 'invited', 'Dara Coach', 'Aoife', 'aoife@test.invalid'),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000e0ac', 'MAILAAA2', 'invited', 'Dara Coach', 'Niamh', null),
  ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000e0ac', 'MAILAAA3', 'ended', 'Dara Coach', 'Cian', 'cian@test.invalid');

create function pg_temp.refused(p_coach uuid, p_link uuid, p_why text) returns void language plpgsql as $$
begin
  begin
    perform public.coach_invite_email_claim(p_coach, p_link);
  exception when others then
    if sqlerrm <> p_why then raise exception 'expected %, got %', p_why, sqlerrm; end if;
    return;
  end;
  raise exception 'expected %, but the send was allowed', p_why;
end;
$$;

do $$
declare d jsonb; l public.coach_links;
  coach uuid := '00000000-0000-0000-0000-00000000e0ac';
  a uuid := '30000000-0000-0000-0000-000000000001';
begin
  -- only the server can claim a send
  if has_function_privilege('authenticated', 'public.coach_invite_email_claim(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.coach_invite_email_claim(uuid, uuid)', 'execute') then
    raise exception 'the app can claim a send';
  end if;

  -- another coach's invitation, one with no email, and one no longer waiting are each refused
  perform pg_temp.refused('00000000-0000-0000-0000-00000000e0ad', a, 'not_found');
  perform pg_temp.refused(coach, '30000000-0000-0000-0000-000000000002', 'no_email');
  perform pg_temp.refused(coach, '30000000-0000-0000-0000-000000000003', 'not_waiting');

  -- the coach's own: the address, the code and the names come back, and the send is counted
  d := public.coach_invite_email_claim(coach, a);
  if d ->> 'email' <> 'aoife@test.invalid' or d ->> 'code' <> 'MAILAAA1' or d ->> 'coach_name' <> 'Dara Coach' then
    raise exception 'claim gave %', d;
  end if;
  select * into l from public.coach_links where id = a;
  if l.emailed_n <> 1 or l.emailed_at is null then raise exception 'the send was not counted'; end if;

  -- not twice in twelve hours; three times at most
  perform pg_temp.refused(coach, a, 'too_soon');
  update public.coach_links set emailed_at = now() - interval '13 hours' where id = a;
  perform public.coach_invite_email_claim(coach, a);
  update public.coach_links set emailed_at = now() - interval '13 hours' where id = a;
  perform public.coach_invite_email_claim(coach, a);
  update public.coach_links set emailed_at = now() - interval '13 hours' where id = a;
  perform pg_temp.refused(coach, a, 'too_many');

  raise warning 'all checks passed';
end;
$$;
rollback;
