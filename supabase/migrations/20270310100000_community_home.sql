-- Community's home: one answer for the coach's Overview of their group chats and journeys. What needs them
-- (reports, a member's question nobody answered, someone new to welcome, invitations nobody answered, a chat gone
-- quiet, travellers gone quiet), this week in four counts, a line a group, and what the Set up page ticks.
-- It reads only the caller's own groups, counts behaviours (posts, reactions, days kept), and names a member only
-- by the name they chose in that group and only where the coach is asked to do something about them: a question
-- to answer or a welcome to give. It never gives a real name, an email, a figure or a member's days.
-- The app's sample works the same rules out on the device (homeFrom in web/src/app/cmyhome.js), held to the
-- same cases by web/test/cmyhome.test.mjs and supabase/tests/community-home.sql.

create or replace function public.community_home() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t_now timestamptz := now();
  today date := current_date;
  groups_ jsonb;
  needs_ jsonb := '[]'::jsonb;
  week_ jsonb;
  setup_ jsonb;
begin
  if me is null then raise exception 'not_signed_in'; end if;

  -- a line a group: members, who took part this week, the coach's last post, travellers and who went quiet
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'kind', g.kind, 'name', g.name, 'closed', g.closed, 'to_all', g.to_all,
           'members', (select count(*) from public.coach_group_members m where m.group_id = g.id and m.state = 'joined'),
           'asked', (select count(*) from public.coach_group_members m where m.group_id = g.id and m.state = 'asked'),
           'active', (select count(distinct x.link_id) from (
                        select p.link_id from public.coach_group_posts p
                         where p.group_id = g.id and p.link_id is not null and p.at > t_now - interval '7 days' and p.at <= t_now
                        union
                        select r.link_id from public.coach_group_reacts r join public.coach_group_posts p on p.id = r.post_id
                         where p.group_id = g.id and r.link_id is not null and r.created_at > t_now - interval '7 days') x),
           'coach_last', (select max(p.at) from public.coach_group_posts p
                           where p.group_id = g.id and p.author = g.coach_id and p.at <= t_now),
           'last', (select max(p.at) from public.coach_group_posts p where p.group_id = g.id and p.at <= t_now),
           'pinned', exists (select 1 from public.coach_group_posts p
                              where p.group_id = g.id and p.author = g.coach_id and p.pinned),
           'start', g.challenge ->> 'start',
           'days', g.challenge ->> 'days',
           'quiet', case when g.kind = 'journey' then (
                      select count(*) from public.coach_group_members m
                       where m.group_id = g.id and m.state = 'joined'
                         and not exists (select 1 from public.coach_group_days d
                                          where d.group_id = g.id and d.link_id = m.link_id and d.day > today - 3))
                    else 0 end,
           'created', g.created_at
         ) order by g.created_at), '[]'::jsonb)
    into groups_
    from public.coach_groups g where g.coach_id = me;

  -- reports waiting, a group at a time
  select needs_ || coalesce(jsonb_agg(jsonb_build_object('k', 'report', 'g', x.gid, 'n', x.n)), '[]'::jsonb) into needs_
    from (select p.group_id gid, count(distinct r.post_id) n
            from public.coach_group_reports r join public.coach_group_posts p on p.id = r.post_id
            join public.coach_groups g on g.id = p.group_id
           where g.coach_id = me group by p.group_id) x;

  -- a member's question nobody answered: words with a question mark, three hours to seven days old, with no post
  -- from the coach in that chat since. The newest five.
  select needs_ || coalesce(jsonb_agg(jsonb_build_object('k', 'question', 'g', x.group_id, 'post', x.id,
                                                         'name', x.nm, 'at', x.at, 'body', x.body) order by x.at desc), '[]'::jsonb)
    into needs_
    from (select p.id, p.group_id, p.at, left(p.body, 120) body, coalesce(nullif(m.name, ''), 'A member') nm
            from public.coach_group_posts p
            join public.coach_groups g on g.id = p.group_id and g.coach_id = me and g.kind = 'chat' and not g.closed
            left join public.coach_group_members m on m.group_id = p.group_id and m.link_id = p.link_id
           where p.link_id is not null and position('?' in p.body) > 0
             and p.at <= t_now - interval '3 hours' and p.at > t_now - interval '7 days'
             and not exists (select 1 from public.coach_group_posts q
                              where q.group_id = p.group_id and q.author = g.coach_id and q.at > p.at and q.at <= t_now)
             and not exists (select 1 from public.coach_group_reports r where r.post_id = p.id)
           order by p.at desc limit 5) x;

  -- someone new to welcome: joined a chat in the last fortnight, with no post from the coach there since
  select needs_ || coalesce(jsonb_agg(jsonb_build_object('k', 'welcome', 'g', x.group_id, 'link', x.link_id,
                                                         'name', x.name, 'at', x.joined_at) order by x.joined_at desc), '[]'::jsonb)
    into needs_
    from (select m.group_id, m.link_id, m.name, m.joined_at
            from public.coach_group_members m
            join public.coach_groups g on g.id = m.group_id and g.coach_id = me and g.kind = 'chat' and not g.closed
           where m.state = 'joined' and m.joined_at > t_now - interval '14 days'
             and not exists (select 1 from public.coach_group_posts q
                              where q.group_id = m.group_id and q.author = g.coach_id and q.at > m.joined_at and q.at <= t_now)
           order by m.joined_at desc limit 8) x;

  -- invitations nobody answered in a week, a count a group
  select needs_ || coalesce(jsonb_agg(jsonb_build_object('k', 'asked', 'g', x.group_id, 'n', x.n)), '[]'::jsonb) into needs_
    from (select m.group_id, count(*) n from public.coach_group_members m
            join public.coach_groups g on g.id = m.group_id and g.coach_id = me and not g.closed
           where m.state = 'asked' and m.asked_at < t_now - interval '7 days' group by m.group_id) x;

  -- a chat with members where the coach has not posted for a week
  select needs_ || coalesce(jsonb_agg(jsonb_build_object('k', 'quiet', 'g', (y ->> 'id')::uuid,
                                                         'since', y ->> 'coach_last')), '[]'::jsonb) into needs_
    from jsonb_array_elements(groups_) y
   where y ->> 'kind' = 'chat' and not (y ->> 'closed')::boolean and (y ->> 'members')::int > 0
     and (y ->> 'created')::timestamptz < t_now - interval '7 days'
     and coalesce((y ->> 'coach_last')::timestamptz, '-infinity'::timestamptz) < t_now - interval '7 days';

  -- a journey under way, three days or more in, where travellers kept nothing for three days
  select needs_ || coalesce(jsonb_agg(jsonb_build_object('k', 'travel', 'g', (y ->> 'id')::uuid,
                                                         'n', (y ->> 'quiet')::int)), '[]'::jsonb) into needs_
    from jsonb_array_elements(groups_) y
   where y ->> 'kind' = 'journey' and not (y ->> 'closed')::boolean and (y ->> 'quiet')::int > 0
     and (y ->> 'start') is not null and (y ->> 'start')::date <= today - 3
     and (y ->> 'start')::date + greatest(1, least(coalesce((y ->> 'days')::int, 28), 90)) - 1 >= today;

  -- this week in four counts
  select jsonb_build_object(
           'members', (select count(distinct m.link_id) from public.coach_group_members m
                         join public.coach_groups g on g.id = m.group_id
                        where g.coach_id = me and g.kind = 'chat' and m.state = 'joined'),
           'active', (select count(distinct x.link_id) from (
                        select p.link_id from public.coach_group_posts p join public.coach_groups g on g.id = p.group_id
                         where g.coach_id = me and p.link_id is not null and p.at > t_now - interval '7 days' and p.at <= t_now
                        union
                        select r.link_id from public.coach_group_reacts r
                          join public.coach_group_posts p on p.id = r.post_id join public.coach_groups g on g.id = p.group_id
                         where g.coach_id = me and r.link_id is not null and r.created_at > t_now - interval '7 days') x),
           'posts', (select count(*) from public.coach_group_posts p join public.coach_groups g on g.id = p.group_id
                      where g.coach_id = me and p.author = me and p.at > t_now - interval '7 days' and p.at <= t_now),
           'travellers', (select count(distinct m.link_id) from public.coach_group_members m
                            join public.coach_groups g on g.id = m.group_id
                           where g.coach_id = me and g.kind = 'journey' and not g.closed and m.state = 'joined'
                             and (g.challenge ->> 'start') is not null and (g.challenge ->> 'start')::date <= today
                             and (g.challenge ->> 'start')::date
                                 + greatest(1, least(coalesce((g.challenge ->> 'days')::int, 28), 90)) - 1 >= today)
         ) into week_;

  -- what the Set up page ticks
  select jsonb_build_object(
           'chats', count(*) filter (where y ->> 'kind' = 'chat'),
           'joined', count(*) filter (where y ->> 'kind' = 'chat' and ((y ->> 'members')::int > 0 or (y ->> 'to_all')::boolean)),
           'pinned', count(*) filter (where y ->> 'kind' = 'chat' and (y ->> 'pinned')::boolean),
           'journeys', count(*) filter (where y ->> 'kind' = 'journey')
         ) into setup_
    from jsonb_array_elements(groups_) y;

  return jsonb_build_object('groups', groups_, 'needs', needs_, 'week', week_, 'setup', setup_, 'at', t_now);
end;
$$;
revoke all on function public.community_home() from public, anon;
grant execute on function public.community_home() to authenticated;
