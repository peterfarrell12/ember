-- A coach's own service figures (Clients, B3): coach_service_figures answers for a coach with no team, and for a
-- team's owner it agrees with that coach's row of coach_team_figures. Runs in one transaction and rolls back.
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

-- a coach with a team (the owner), six clients; and a coach on her own with one
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000005' || lpad(i::text, 2, '0'))::uuid, 'sf' || i || '@test.invalid'
    from generate_series(0, 9) i;
insert into public.coach_teams (owner_id, name, owner_name) values ('00000000-0000-0000-0000-000000000500', 'Team', 'Owner');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at)
  select ('20000000-0000-0000-0000-0000000005' || lpad(i::text, 2, '0'))::uuid,
         '00000000-0000-0000-0000-000000000500',
         ('00000000-0000-0000-0000-0000000005' || lpad(i::text, 2, '0'))::uuid,
         'SF' || i, 'active', 'Owner', 'Client ' || i, now() - interval '20 days'
    from generate_series(1, 6) i;
-- the coach as their own client never counts
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('20000000-0000-0000-0000-000000000599', '00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000500', 'SFME', 'active', 'Owner', 'Me', now() - interval '20 days'),
  ('20000000-0000-0000-0000-000000000509', '00000000-0000-0000-0000-000000000509', '00000000-0000-0000-0000-000000000508', 'SFSOLO', 'active', 'Solo', 'Client', now() - interval '5 days');

-- check-ins: clients 1-3 answered within a day, 4 after three days, 5 waiting three days, 6 in an hour ago
insert into public.coach_checkins (link_id, week, kind, created_at, feedback, feedback_at)
  select ('20000000-0000-0000-0000-0000000005' || lpad(i::text, 2, '0'))::uuid, date_trunc('week', now())::date - 7, 'checkin',
         case when i = 6 then now() - interval '1 hour' else now() - interval '6 days' end,
         case when i <= 4 then 'Good week' end,
         case when i <= 3 then now() - interval '5 days' when i = 4 then now() - interval '3 days' end
    from generate_series(1, 6) i;
-- the solo coach's client: first check-in two days after accepting
insert into public.coach_checkins (link_id, week, kind, created_at)
  values ('20000000-0000-0000-0000-000000000509', date_trunc('week', now())::date, 'checkin', now() - interval '3 days');
-- messages: client 1 writes twice, the coach answers 30 minutes later; client 2 writes and is answered in 90
insert into public.coach_messages (link_id, sender, body, created_at) values
  ('20000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-000000000501', 'Hi', now() - interval '2 days'),
  ('20000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-000000000501', 'Quick one', now() - interval '2 days' + interval '5 minutes'),
  ('20000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-000000000500', 'Sure', now() - interval '2 days' + interval '30 minutes'),
  ('20000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000502', 'Hello', now() - interval '1 day'),
  ('20000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000500', 'Hey', now() - interval '1 day' + interval '90 minutes');

do $$
declare s jsonb; t jsonb;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-000000000500');
  s := public.coach_service_figures(28);
  t := (public.coach_team_figures(28) -> 'coaches') -> 0;
  if (s ->> 'clients')::int <> 6 then raise exception 'clients %', s ->> 'clients'; end if;
  if (s ->> 'ck_due')::int <> 5 or (s ->> 'ck_ok')::int <> 3 or (s ->> 'ck_late')::int <> 1 then raise exception 'check-ins %', s; end if;
  if (s ->> 'reply_n')::int <> 2 or (s ->> 'reply_day')::int <> 2 or (s ->> 'reply_mins')::int <> 60 then raise exception 'replies %', s; end if;
  -- the team's own row says the same
  if (t ->> 'ck_due') <> (s ->> 'ck_due') or (t ->> 'ck_on_time') <> (s ->> 'ck_ok') or (t ->> 'ck_late') <> (s ->> 'ck_late')
     or (t ->> 'reply_n') <> (s ->> 'reply_n') or (t ->> 'reply_mins') <> (s ->> 'reply_mins') or (t ->> 'clients') <> (s ->> 'clients')
    then raise exception 'disagrees with the team: % against %', s, t; end if;

  -- a coach on her own has her figures too (the team's function refuses her)
  perform pg_temp.as_user('00000000-0000-0000-0000-000000000509');
  s := public.coach_service_figures(7);
  if (s ->> 'days')::int <> 7 or (s ->> 'clients')::int <> 1 then raise exception 'solo %', s; end if;
  if (s ->> 'first_n')::int <> 1 or (s ->> 'first_days')::numeric <> 2.0 then raise exception 'first check-in %', s; end if;
  if s ->> 'reply_mins' is not null then raise exception 'a median from nothing'; end if;
  begin
    perform public.coach_team_figures(28);
    raise exception 'the team function answered a coach with no team';
  exception when others then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
  -- signed out: nothing
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}', true);
  begin
    perform public.coach_service_figures(28);
    raise exception 'answered someone signed out';
  exception when others then
    if sqlerrm <> 'not_signed_in' then raise; end if;
  end;
end $$;

select 'all checks passed';
rollback;
