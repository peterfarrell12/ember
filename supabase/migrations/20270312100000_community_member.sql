-- Community, round 3: what a member sees in Hub without opening each chat: the calls to come and the polls not
-- yet answered in the group chats they joined ("Community: the research and the improved feature set",
-- 17 December 2026). Their own answer only, never anyone else's; nothing about who else answered.
create function public.coach_group_asks_mine() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x ->> 'sort'), '[]'::jsonb)
    from (
      select jsonb_build_object(
               'group', g.id, 'name', m.name, 'gname', g.name, 'post', p.id, 'k', p.ref ->> 'k',
               't', case when p.ref ->> 'k' = 'call' then p.ref ->> 't' else left(p.body, 120) end,
               'at', case when p.ref ->> 'k' = 'call' then p.ref ->> 'at' end,
               'mins', case when p.ref ->> 'k' = 'call' then (p.ref ->> 'mins')::int end,
               'url', case when p.ref ->> 'k' = 'call' then p.ref ->> 'url' end,
               'mine', a.choice,
               'sort', case when p.ref ->> 'k' = 'call' then p.ref ->> 'at' else to_char(p.at, 'YYYY-MM-DD"T"HH24:MI:SS') end
             ) as x
        from public.coach_links l
        join public.coach_group_members m on m.link_id = l.id and m.state = 'joined'
        join public.coach_groups g on g.id = m.group_id and g.kind = 'chat' and not g.closed
        join public.coach_group_posts p on p.group_id = g.id and p.at <= now()
        left join public.coach_group_answers a on a.post_id = p.id and a.link_id = l.id
       where l.client_id = (select auth.uid())
         and l.status in ('active', 'paused')
         and (
           (p.ref ->> 'k' = 'call' and (p.ref ->> 'at')::timestamptz + make_interval(mins => (p.ref ->> 'mins')::int) > now()
                                   and (p.ref ->> 'at')::timestamptz < now() + interval '14 days')
           or (p.ref ->> 'k' = 'poll' and p.at > now() - interval '14 days')
         )
       limit 20
    ) s;
$$;
revoke all on function public.coach_group_asks_mine() from public, anon;
grant execute on function public.coach_group_asks_mine() to authenticated;
