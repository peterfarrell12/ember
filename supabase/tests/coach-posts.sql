-- Posts on the clock (coach_posts): who may read and write them, when one goes by itself and when the coach is told
-- instead, and that nothing goes twice. And a block of the page put away. One transaction, rolled back.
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
  return sqlerrm like '%' || why || '%';
end;
$$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f50', 'coach@posts.invalid'),
  ('00000000-0000-0000-0000-000000000f51', 'other@posts.invalid');
insert into public.push_subs (user_id, kind, token, p256dh, auth)
  values ('00000000-0000-0000-0000-000000000f50', 'web', 'https://push.example/posts-1', 'a', 'b');

do $$
declare
  me constant uuid := '00000000-0000-0000-0000-000000000f50';
  other constant uuid := '00000000-0000-0000-0000-000000000f51';
  pic constant text := me || '/abc.jpg';
  r jsonb;
begin
  assert (select value #>> '{}' from public.ember_settings where key = 'social_posts') = 'testers', 'starts on testers';
  perform pg_temp.as_user(me::text);
  set local role authenticated;
  assert pg_temp.refused('select * from public.coach_posts', 'permission denied'), 'nobody reads the table';
  assert pg_temp.refused('select public.coach_post_claim(5)', 'permission denied'), 'a coach cannot claim';
  assert pg_temp.refused('select public.coach_post_tick()', 'permission denied'), 'nor run the clock';
  r := public.coach_posts_mine();
  assert not (r ->> 'offered')::boolean and r -> 'live' = '[]'::jsonb and r -> 'rows' = '[]'::jsonb, 'nothing yet';
  -- what is refused
  assert public.coach_post_put(jsonb_build_object('id', 'p0', 'k', 'post', 'at', now() + interval '1 day', 'words', ' ')) ->> 'no' = 'empty', 'no words';
  assert public.coach_post_put(jsonb_build_object('id', 'p0', 'k', 'post', 'at', now() - interval '1 day', 'words', 'x')) ->> 'no' = 'past', 'a time gone by';
  assert pg_temp.refused(format('select public.coach_post_put(%L)', jsonb_build_object('id', 'p0', 'k', 'post', 'at', now() + interval '1 day', 'words', 'x', 'pic', other || '/abc.jpg')), 'bad_post'), 'another coach''s picture';
  assert pg_temp.refused(format('select public.coach_post_put(%L)', jsonb_build_object('id', 'p0', 'k', 'email', 'at', now() + interval '1 day', 'words', 'x')), 'bad_post'), 'only posts and stories';
  -- one with nothing connected: a reminder
  r := public.coach_post_put(jsonb_build_object('id', 'p1', 'k', 'post', 'to', '["ig","tt"]'::jsonb, 'at', now() + interval '1 day', 'words', 'Six places', 'pic', pic));
  assert (r ->> 'ok')::boolean and not (r ->> 'auto')::boolean, 'kept, and said not to go by itself';
  perform public.coach_post_put(jsonb_build_object('id', 's1', 'k', 'story', 'at', now() + interval '1 day', 'words', 'A look'));
  reset role;

  perform public.coach_post_tick();
  assert (select count(*) from public.coach_posts where coach_id = me and state = 'queued') = 2, 'nothing before its time';
  update public.coach_posts set at = now() - interval '1 minute' where coach_id = me;
  assert public.coach_post_claim(5) = '[]'::jsonb, 'nothing to post by itself';
  perform public.coach_post_tick();
  perform public.coach_post_tick();
  assert (select count(*) from public.coach_posts where coach_id = me and state = 'told') = 2, 'both told';
  assert (select count(*) from public.push_queue where user_id = me and kind = 'post') = 2, 'one notification each, once';
  assert not exists (select 1 from public.push_queue where user_id = me and (body like '%places%' or body like '%look%')), 'never a word of it';

  -- offered and connected: it goes by itself
  insert into public.ig_testers (user_id) values (me);
  perform public.ig_link_put(me, '17841400000000050', 'coachposts', 'tok-9', now() + interval '60 days');
  assert not public.coach_post_auto(me), 'connected without the yes to posting';
  perform public.ig_posts_allowed(me, true);
  assert public.coach_post_auto(me), 'and with it';
  perform pg_temp.as_user(me::text);
  set local role authenticated;
  assert public.coach_posts_mine() -> 'live' = '["ig"]'::jsonb, 'the app is told';
  assert public.coach_posts_mine()::text not like '%tok-9%', 'never the token';
  r := public.coach_post_put(jsonb_build_object('id', 'p1', 'k', 'post', 'to', '["ig"]'::jsonb, 'at', now() + interval '1 day', 'words', 'Six places', 'pic', pic));
  assert (r ->> 'auto')::boolean, 'put back on the clock, and by itself';
  assert not (public.coach_post_put(jsonb_build_object('id', 'p2', 'k', 'post', 'to', '["ig"]'::jsonb, 'at', now() + interval '1 day', 'words', 'No picture')) ->> 'auto')::boolean, 'Instagram needs a picture';
  assert (select x ->> 'words' from jsonb_array_elements(public.coach_posts_mine() -> 'rows') x where x ->> 'id' = 'p2') = 'No picture', 'the coach reads back what is waiting';
  reset role;
  update public.coach_posts set at = now() - interval '1 minute' where coach_id = me and piece = 'p1';
  perform public.coach_post_tick();
  assert (select state from public.coach_posts where coach_id = me and piece = 'p1') = 'queued', 'left for the function';
  r := public.coach_post_claim(5);
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'token' = 'tok-9', 'claimed with what the function needs';
  assert public.coach_post_claim(5) = '[]'::jsonb, 'never twice';
  perform pg_temp.as_user(me::text);
  set local role authenticated;
  assert public.coach_post_put(jsonb_build_object('id', 'p1', 'k', 'post', 'at', now() + interval '1 day', 'words', 'Changed')) ->> 'no' = 'sending', 'not changed on its way';
  assert not public.coach_post_drop('p1'), 'nor taken back';
  assert public.coach_post_drop('p2'), 'one not yet gone is';
  reset role;
  perform public.coach_post_done(me, 'p1', true, '');
  assert (select state from public.coach_posts where coach_id = me and piece = 'p1') = 'posted', 'posted';

  -- claimed and never answered for: said to be unsure, once
  insert into public.coach_posts (coach_id, piece, k, places, words, pic, at, state, claimed_at)
    values (me, 'p3', 'post', '{ig}', 'x', pic, now() - interval '20 minutes', 'sending', now() - interval '16 minutes'),
           (me, 'p4', 'post', '{ig}', 'x', pic, now() - interval '7 hours', 'queued', null);
  perform public.coach_post_tick();
  assert (select why from public.coach_posts where coach_id = me and piece = 'p3') = 'unsure', 'unsure';
  assert (select why from public.coach_posts where coach_id = me and piece = 'p4') = 'late', 'too late to send';
  assert (select count(*) from public.push_queue where user_id = me and body = 'A post did not go out') = 2, 'the coach is told of each, once';
  perform public.coach_post_tick();
  assert (select count(*) from public.push_queue where user_id = me and body = 'A post did not go out') = 2, 'and not again';

  -- another coach sees none of it
  perform pg_temp.as_user(other::text);
  set local role authenticated;
  assert public.coach_posts_mine() -> 'rows' = '[]'::jsonb, 'not another coach''s';
  assert public.coach_post_drop('p1'), 'nothing of theirs by that name';
  reset role;
  assert exists (select 1 from public.coach_posts where coach_id = me and piece = 'p1'), 'and it is untouched';

  -- a block put away on the page
  update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';
  insert into public.coach_pages (coach_id, slug, name, about, offers, state, published_at)
    values (me, 'posts-coach', 'Ann', 'About me', 'One to one', 'published', now());
  assert public.coach_page_web('posts-coach') ->> 'about' = 'About me', 'shown';
  update public.coach_pages set hid = '{about,faqs,booking}' where coach_id = me;
  r := public.coach_page_web('posts-coach');
  assert r ->> 'about' = '' and r ->> 'offers' = 'One to one' and not (r ->> 'booking')::boolean, 'put away, the rest stays';
  raise notice 'coach posts: all checks passed';
end;
$$;
rollback;
