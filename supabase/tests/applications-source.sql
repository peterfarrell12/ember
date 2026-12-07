-- Where an application to a coach's page came from (coach_apply with p_src, the src column).
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/applications-source.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000a5c01', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-0000000a5c02', 'bea@test.invalid');
insert into public.coach_pages (coach_id, slug, name, open) values
  ('00000000-0000-0000-0000-0000000a5c01', 'src-test-page', 'Ann', true);

do $$
declare s text;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000a5c02');
  -- the older call still works and says nothing about where they came from
  perform public.coach_apply('src-test-page', 'Bea', 'hello');
  select a.src into s from public.coach_applications a where a.user_id = '00000000-0000-0000-0000-0000000a5c02';
  if s <> '' then raise exception 'the older call kept %', s; end if;
  -- a word from the list is kept; applying again while new replaces it
  perform public.coach_apply('src-test-page', 'Bea', 'hello', 'qr');
  select a.src into s from public.coach_applications a where a.user_id = '00000000-0000-0000-0000-0000000a5c02';
  if s <> 'qr' then raise exception 'src was %', s; end if;
  -- anything else is kept as nothing
  perform public.coach_apply('src-test-page', 'Bea', 'hello', '<b>bold</b>');
  select a.src into s from public.coach_applications a where a.user_id = '00000000-0000-0000-0000-0000000a5c02';
  if s <> '' then raise exception 'a word outside the list was kept: %', s; end if;
  if has_function_privilege('anon', 'public.coach_apply(text, text, text, text)', 'execute') then
    raise exception 'someone signed out can apply';
  end if;
  raise notice 'all checks passed';
end $$;
rollback;
