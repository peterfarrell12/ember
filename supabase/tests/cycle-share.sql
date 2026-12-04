-- Sharing a cycle with a coach: what a link may hold, who may set it, and what changing it removes.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/cycle-share.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000cc01', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000cc02', 'aoife@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000cc01', '00000000-0000-0000-0000-00000000cc02', 'CY1', 'active', 'Coach', 'Aoife');
insert into public.coach_assign (link_id) values ('10000000-0000-0000-0000-0000000000c1') on conflict do nothing;

do $$
declare s jsonb; failed boolean;
begin
  -- the rule itself: four areas as before, and the cycle only at level 1 or 2
  s := public.coach_share_clean('{"food": true}'::jsonb);
  if s <> '{"food": true, "training": false, "weight": false, "recovery": false}'::jsonb then
    raise exception 'a share without the cycle should look as it always did, got %', s;
  end if;
  if public.coach_share_clean('{"cycle": 1}'::jsonb) -> 'cycle' <> '1'::jsonb then raise exception 'level 1 was not kept'; end if;
  if public.coach_share_clean('{"cycle": 2}'::jsonb) -> 'cycle' <> '2'::jsonb then raise exception 'level 2 was not kept'; end if;
  if public.coach_share_clean('{"cycle": 0}'::jsonb) ? 'cycle' then raise exception 'level 0 should leave no trace'; end if;
  if public.coach_share_clean('{"cycle": 3}'::jsonb) ? 'cycle' then raise exception 'level 3 does not exist'; end if;
  if public.coach_share_clean('{"cycle": true}'::jsonb) ? 'cycle' then raise exception 'true is not a level'; end if;
  if public.coach_share_clean('{"cycle": "2"}'::jsonb) ? 'cycle' then raise exception 'a word is not a level'; end if;
  if public.coach_share_clean('{"cycle": 1.5}'::jsonb) ? 'cycle' then raise exception 'a fraction is not a level'; end if;
  if public.coach_share_clean('{"cycle": null}'::jsonb) ? 'cycle' then raise exception 'null is not a level'; end if;

  -- the client sets it, and the copy the coach had goes at once
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000cc02');
  perform public.coach_publish('{"name": "Aoife"}'::jsonb);
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000c1', 'share', '{"weight": true, "cycle": 2}'::jsonb);
  select l.share into s from public.coach_links l where l.id = '10000000-0000-0000-0000-0000000000c1';
  if s -> 'cycle' <> '2'::jsonb or (s ->> 'weight')::boolean is not true then raise exception 'the client could not share it: %', s; end if;
  if exists (select 1 from public.coach_status c where c.link_id = '10000000-0000-0000-0000-0000000000c1') then
    raise exception 'the old copy stayed after the choice changed';
  end if;

  -- switching it off again leaves no trace on the link, and removes the copy that held it
  perform public.coach_publish('{"name": "Aoife", "cy": {"lv": 2}}'::jsonb);
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000c1', 'share', '{"weight": true, "cycle": 0}'::jsonb);
  select l.share into s from public.coach_links l where l.id = '10000000-0000-0000-0000-0000000000c1';
  if s ? 'cycle' then raise exception 'switched off, the link still says %', s; end if;
  if exists (select 1 from public.coach_status c where c.link_id = '10000000-0000-0000-0000-0000000000c1') then
    raise exception 'the copy with the cycle in it stayed after it was switched off';
  end if;

  -- the coach cannot switch it on
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000cc01');
  failed := false;
  begin
    perform public.coach_link_update('10000000-0000-0000-0000-0000000000c1', 'share', '{"cycle": 2}'::jsonb);
  exception when others then failed := true;
  end;
  select l.share into s from public.coach_links l where l.id = '10000000-0000-0000-0000-0000000000c1';
  if s ? 'cycle' then raise exception 'a coach switched on a client''s cycle sharing: %', s; end if;
  if not failed then raise exception 'a coach changing what is shared should be refused'; end if;

  raise notice 'all checks passed';
end;
$$;
rollback;
