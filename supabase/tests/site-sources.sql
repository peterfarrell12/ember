-- The website's waitlist with where each person came from, the Playbook, and the site's own counts
-- (waitlist_join, site_count, the pilot views).
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/site-sources.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

do $$
declare
  r record;
  n integer;
  d date := (now() at time zone 'Europe/Dublin')::date;
  i integer;
begin
  -- the names: a word from the list as it is, anything else 'other', nothing as nothing
  if public.site_src('ig') <> 'ig' or public.site_src(' IG ') <> 'ig' then raise exception 'a known word was changed'; end if;
  if public.site_src('<script>') <> 'other' or public.site_src('instagram') <> 'other' then raise exception 'an unknown word was kept'; end if;
  if public.site_src('') <> '' or public.site_src(null) <> '' then raise exception 'nothing became something'; end if;
  if public.site_tag('Reel, 2 Dec: Protein!') <> 'reel-2-dec-protein' then raise exception 'tag was %', public.site_tag('Reel, 2 Dec: Protein!'); end if;
  if char_length(public.site_tag(repeat('a', 90))) <> 40 then raise exception 'a long tag was kept whole'; end if;
  if public.site_tag('<b>') <> 'b' or public.site_tag('--') <> '' then raise exception 'a tag kept marks'; end if;

  -- the older call (a page loaded before the change) still joins, with no source
  perform public.waitlist_join(p_email => 'old@src-test.invalid', p_kind => 'coach', p_consent => true,
    p_name => 'Old', p_clients => '1-5', p_app => 'Trainerize');
  select * into r from public.waitlist where email = 'old@src-test.invalid';
  if r.src <> '' or r.src_tag <> '' or r.playbook then raise exception 'the older call kept a source or the Playbook'; end if;

  -- a tagged sign-up that asked for the Playbook
  perform public.waitlist_join('new@src-test.invalid', 'coach', true, 'New', '6-20', 'Kahunas', 'ig', 'Bio Link', true);
  select * into r from public.waitlist where email = 'new@src-test.invalid';
  if r.src <> 'ig' or r.src_tag <> 'bio-link' or not r.playbook then raise exception 'kept % / % / %', r.src, r.src_tag, r.playbook; end if;

  -- a word outside the list is 'other'; a label with no source is dropped
  perform public.waitlist_join('odd@src-test.invalid', 'self', true, '', '', '', 'javascript:alert(1)', 'x', false);
  select * into r from public.waitlist where email = 'odd@src-test.invalid';
  if r.src <> 'other' or r.src_tag <> 'x' then raise exception 'an odd source kept % / %', r.src, r.src_tag; end if;
  perform public.waitlist_join('bare@src-test.invalid', 'self', true, '', '', '', '', 'label', false);
  select * into r from public.waitlist where email = 'bare@src-test.invalid';
  if r.src <> '' or r.src_tag <> '' then raise exception 'a label was kept with no source'; end if;

  -- coming back for the Playbook marks it; where they first came from stays; no second row
  perform public.waitlist_join('OLD@src-test.invalid', 'coach', true, 'Old', '', '', 'tt', 'later', true);
  select * into r from public.waitlist where lower(email) = 'old@src-test.invalid';
  if not r.playbook then raise exception 'coming back for the Playbook was not marked'; end if;
  if r.src <> '' or r.name <> 'Old' or r.clients <> '1-5' then raise exception 'a second join changed the first'; end if;
  -- and joining again without it does not take it back
  perform public.waitlist_join('new@src-test.invalid', 'coach', true, '', '', '', 'fb', '', false);
  select * into r from public.waitlist where email = 'new@src-test.invalid';
  if not r.playbook or r.src <> 'ig' then raise exception 'a later join took the Playbook or the source away'; end if;
  select count(*) into n from public.waitlist where email like '%@src-test.invalid';
  if n <> 4 then raise exception '% rows for 4 people', n; end if;

  -- still nothing without consent
  begin
    perform public.waitlist_join('no@src-test.invalid', 'coach', false, '', '', '', 'ig', '', true);
    raise exception 'joined without consent';
  exception when sqlstate '22023' then null;
  end;

  -- counts: a visit and a download for a link, added up by day
  delete from public.site_counts where day = d;
  delete from public.site_count_hours;
  perform public.site_count('visit', 'ig', 'bio link');
  perform public.site_count('visit', 'ig', 'bio-link');
  perform public.site_count('visit');
  perform public.site_count('download', 'ig', 'bio-link');
  perform public.site_count('visit', 'made-up', 'x');
  select c.n into n from public.site_counts c where day = d and kind = 'visit' and src = 'ig' and src_tag = 'bio-link';
  if n <> 2 then raise exception 'two visits counted as %', n; end if;
  select c.n into n from public.site_counts c where day = d and kind = 'visit' and src = '' and src_tag = '';
  if n <> 1 then raise exception 'a visit with no tag counted as %', n; end if;
  select c.n into n from public.site_counts c where day = d and kind = 'visit' and src = 'other' and src_tag = 'x';
  if n <> 1 then raise exception 'an unknown source was not counted as other'; end if;
  begin
    perform public.site_count('signup', 'ig', '');
    raise exception 'an unknown kind was counted';
  exception when sqlstate '22023' then null;
  end;

  -- past 300 rows in a day a new label is dropped and its source still counted
  for i in 1..300 loop perform public.site_count('visit', 'tt', 'label-' || i); end loop;
  select count(*) into n from public.site_counts where day = d;
  if n > 301 then raise exception '% rows in a day', n; end if;
  perform public.site_count('visit', 'yt', 'one-more');
  if exists (select 1 from public.site_counts where day = d and src_tag = 'one-more') then
    raise exception 'a label was kept past the day''s limit';
  end if;
  select c.n into n from public.site_counts c where day = d and kind = 'visit' and src = 'yt' and src_tag = '';
  if n is distinct from 1 then raise exception 'past the limit the source was not counted'; end if;
  -- a label already there still counts
  perform public.site_count('visit', 'ig', 'bio-link');
  select c.n into n from public.site_counts c where day = d and kind = 'visit' and src = 'ig' and src_tag = 'bio-link';
  if n <> 3 then raise exception 'a known label stopped counting'; end if;

  -- past 3,000 in an hour nothing more is counted
  update public.site_count_hours set n = 3000;
  perform public.site_count('visit', 'ig', 'bio-link');
  select c.n into n from public.site_counts c where day = d and kind = 'visit' and src = 'ig' and src_tag = 'bio-link';
  if n <> 3 then raise exception 'counted past the hour''s limit'; end if;

  -- the owner's views
  select * into r from pilot.waitlist_sources where src = 'ig' and src_tag = 'bio-link';
  if r.visits <> 3 or r.signups <> 1 or r.coaches <> 1 or r.asked_for_playbook <> 1 or r.playbook_downloads <> 1 then
    raise exception 'waitlist_sources says % visits, % sign-ups, % asked, % downloads', r.visits, r.signups, r.asked_for_playbook, r.playbook_downloads;
  end if;
  if not exists (select 1 from pilot.waitlist_weekly where src = 'ig' and signups >= 1 and asked_for_playbook >= 1) then
    raise exception 'waitlist_weekly has no row for ig';
  end if;
  select * into r from pilot.site_daily where day = d and src = 'ig' and src_tag = 'bio-link';
  if r.visits <> 3 or r.playbook_downloads <> 1 then raise exception 'site_daily says % and %', r.visits, r.playbook_downloads; end if;

  -- who may do what: anyone may join and count; nobody reads; the helpers and views are not the API's
  if not has_function_privilege('anon', 'public.waitlist_join(text, text, boolean, text, text, text, text, text, boolean)', 'execute') then
    raise exception 'a visitor cannot join';
  end if;
  if not has_function_privilege('anon', 'public.site_count(text, text, text)', 'execute') then raise exception 'a visitor is not counted'; end if;
  if has_table_privilege('anon', 'public.site_counts', 'select') or has_table_privilege('authenticated', 'public.site_counts', 'select')
     or has_table_privilege('anon', 'public.site_counts', 'insert') or has_table_privilege('authenticated', 'public.site_count_hours', 'select')
     or has_table_privilege('anon', 'public.waitlist', 'select') then
    raise exception 'the tables can be read or written through the API';
  end if;
  if has_table_privilege('anon', 'pilot.waitlist_sources', 'select') or has_table_privilege('authenticated', 'pilot.site_daily', 'select')
     or has_table_privilege('authenticated', 'pilot.waitlist_weekly', 'select') then
    raise exception 'the owner''s views can be read through the API';
  end if;
  raise notice 'all checks passed';
end $$;
rollback;
