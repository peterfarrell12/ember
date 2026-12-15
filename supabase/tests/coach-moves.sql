-- Moving to Ember, the tracker: a coach reads and writes only their own row, an Ember admin reads every row and
-- adds one by email, nobody reads the table, and nothing of a client's is in it.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/coach-moves.sql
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
  return sqlerrm = why;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000bb01', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000bb02', 'Other-Coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000bb03', 'admin@test.invalid'),
  ('00000000-0000-0000-0000-00000000bb04', 'client@test.invalid');
insert into public.ember_admins (user_id) values ('00000000-0000-0000-0000-00000000bb03');

do $$
declare
  coach constant text := '00000000-0000-0000-0000-00000000bb01';
  other constant text := '00000000-0000-0000-0000-00000000bb02';
  admin constant text := '00000000-0000-0000-0000-00000000bb03';
  client constant text := '00000000-0000-0000-0000-00000000bb04';
  d jsonb; inv record; n integer;
begin
  -- nobody is being moved until they say so
  perform pg_temp.as_user(coach);
  if public.coach_move_mine() is not null then raise exception 'no row should exist yet'; end if;
  if public.coach_move_tell('clients', 3) is not null then raise exception 'telling without a row should do nothing'; end if;
  if (select count(*) from public.coach_moves) <> 0 then raise exception 'telling must not start a row'; end if;

  -- saying which app starts the row
  if not pg_temp.refused($q$select public.coach_move_start('Not An App!')$q$, 'bad_app') then
    raise exception 'an app that is not an id should be refused';
  end if;
  d := public.coach_move_start('trainerize');
  if d ->> 'from' <> 'trainerize' or (d ->> 'clients')::int <> 0 or (d ->> 'done')::boolean then
    raise exception 'a fresh row should be empty: %', d;
  end if;
  if d ? 'email' or d ? 'note' or d ? 'coach' then raise exception 'a coach''s own row carries no admin fields: %', d; end if;

  -- counts only ever go up, by kind, and a wrong kind is refused
  perform public.coach_move_tell('clients', 12);
  perform public.coach_move_tell('progs', 3);
  perform public.coach_move_tell('progs', -5);
  perform public.coach_move_tell('plans', 1);
  d := public.coach_move_tell('targets', 9);
  if (d ->> 'clients')::int <> 12 or (d ->> 'progs')::int <> 3 or (d ->> 'plans')::int <> 1 or (d ->> 'targets')::int <> 9 then
    raise exception 'the counts should add up by kind: %', d;
  end if;
  if not pg_temp.refused($q$select public.coach_move_tell('names', 1)$q$, 'bad_kind') then
    raise exception 'only the four kinds are counted';
  end if;
  d := public.coach_move_tell('clients', 100000);
  if (d ->> 'clients')::int <> 512 then raise exception 'one telling is capped at 500: %', d; end if;

  -- changing the app keeps what was counted
  d := public.coach_move_start('kahunas');
  if d ->> 'from' <> 'kahunas' or (d ->> 'progs')::int <> 3 then raise exception 'changing the app should keep the counts: %', d; end if;

  -- forms and welcome, and finished; a null leaves either alone
  d := public.coach_move_mark(true, null);
  if not (d ->> 'kit')::boolean or (d ->> 'done')::boolean then raise exception 'kit only: %', d; end if;
  d := public.coach_move_mark(null, true);
  if not (d ->> 'kit')::boolean or not (d ->> 'done')::boolean then raise exception 'done, kit kept: %', d; end if;
  d := public.coach_move_mark(null, false);
  if (d ->> 'done')::boolean then raise exception 'not finished after all: %', d; end if;

  -- invited and accepted are counted from the coach's own links since the move started; their own link never counts
  select * into inv from public.coach_invite('Dara Coach', 'Aoife') as t;
  perform public.coach_invite('Dara Coach', 'Conor');
  perform public.coach_self_add('Dara Coach', 'Dara', '{"food": true}');
  perform pg_temp.as_user(client);
  perform public.coach_accept((select l.code from public.coach_links l where l.coach_id = coach::uuid and l.client_name = 'Aoife' limit 1), 'Aoife', '{"food": true}');
  perform pg_temp.as_user(coach);
  d := public.coach_move_mine();
  if (d ->> 'invited')::int <> 2 or (d ->> 'accepted')::int <> 1 then
    raise exception 'two invited and one accepted, the coach''s own link left out: %', d;
  end if;

  -- another coach sees nothing of it, and has no row of their own
  perform pg_temp.as_user(other);
  if public.coach_move_mine() is not null then raise exception 'another coach should have no row'; end if;
  if not pg_temp.refused($q$select public.ember_moves()$q$, 'not_admin') then raise exception 'only an admin lists moves'; end if;
  if not pg_temp.refused($q$select public.ember_move_add('coach@test.invalid', 'other')$q$, 'not_admin') then raise exception 'only an admin adds'; end if;
  if not pg_temp.refused(format($q$select public.ember_move_set(%L, '{"done": true}')$q$, coach), 'not_admin') then raise exception 'only an admin sets'; end if;
  if not pg_temp.refused(format($q$select public.ember_move_drop(%L)$q$, coach), 'not_admin') then raise exception 'only an admin drops'; end if;

  -- nobody reads or writes the table through the API
  set local role authenticated;
  if not pg_temp.refused('select count(*) from public.coach_moves', 'permission denied for table coach_moves') then
    raise exception 'the table should not be readable';
  end if;
  if not pg_temp.refused($q$update public.coach_moves set clients = 1$q$, 'permission denied for table coach_moves') then
    raise exception 'the table should not be writable';
  end if;
  if not pg_temp.refused($q$select public.coach_move_json(null, true)$q$, 'permission denied for function coach_move_json') then
    raise exception 'the row''s reader is not for the API';
  end if;
  reset role;

  -- the admin sees every row, with the coach's email and nothing of a client's
  perform pg_temp.as_user(admin);
  d := public.ember_moves();
  if jsonb_array_length(d) <> 1 or d -> 0 ->> 'email' <> 'coach@test.invalid' or (d -> 0 ->> 'invited')::int <> 2 then
    raise exception 'the admin''s list: %', d;
  end if;
  if d::text ~ 'Aoife|Conor|client@test' then raise exception 'no client is ever in the list: %', d; end if;

  -- adding by email, whatever its case; an email with no account is said
  if not pg_temp.refused($q$select public.ember_move_add('nobody@test.invalid', 'other')$q$, 'no_account') then
    raise exception 'an email with no account should be refused';
  end if;
  d := public.ember_move_add(' other-coach@TEST.invalid ', '1fit');
  if d ->> 'from' <> '1fit' or not (d ->> 'by_admin')::boolean then raise exception 'added by an admin: %', d; end if;
  if jsonb_array_length(public.ember_moves()) <> 2 then raise exception 'two coaches should be listed'; end if;

  -- marks and a note; a key left out is left alone
  d := public.ember_move_set(other::uuid, '{"exports": true, "note": "  Files in on Friday  "}');
  if not (d ->> 'exports')::boolean or d ->> 'note' <> 'Files in on Friday' or (d ->> 'done')::boolean then
    raise exception 'exports and note: %', d;
  end if;
  d := public.ember_move_set(other::uuid, '{"done": true}');
  if not (d ->> 'exports')::boolean or not (d ->> 'done')::boolean or d ->> 'note' <> 'Files in on Friday' then
    raise exception 'done, the rest kept: %', d;
  end if;
  if not pg_temp.refused($q$select public.ember_move_set('00000000-0000-0000-0000-00000000bb09', '{"done": true}')$q$, 'not_found') then
    raise exception 'a coach who is not listed cannot be set';
  end if;

  -- the coach added by an admin sees their own row, without the note
  perform pg_temp.as_user(other);
  d := public.coach_move_mine();
  if d ->> 'from' <> '1fit' or not (d ->> 'exports')::boolean or d ? 'note' or d ? 'email' then
    raise exception 'their own row, with no note: %', d;
  end if;

  -- taken off the list; and a deleted account takes its row with it
  perform pg_temp.as_user(admin);
  perform public.ember_move_drop(other::uuid);
  if jsonb_array_length(public.ember_moves()) <> 1 then raise exception 'one coach should be left'; end if;
  delete from auth.users where id = coach::uuid;
  select count(*) into n from public.coach_moves;
  if n <> 0 then raise exception 'a deleted account should leave no row'; end if;

end;
$$;

select 'all checks passed' as result;
rollback;
