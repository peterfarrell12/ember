-- Sales, rebuilt: round 4, beyond the other tools (owner's approval, 17 December 2026, "Approve as recommended", of
-- "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp).
--
-- Sources by clients who stay: of the leads that became clients (the lead's link was accepted) in a period, how many
-- had been coaching for 90 days and how many of those were still coaching then. Counted from dates and states only:
-- nothing of a client is read. A client moved to another coach of the team counts as staying (the coaching went on);
-- the coach as their own client is never counted. A seat reads only the leads that are theirs, as sales_figures.
-- p_by is '' (one row), 'src', 'setter' or 'closer'.

create or replace function public.sales_stay(p_ws uuid, p_from date, p_to date, p_by text default 'src') returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  role text := public.sales_role(p_ws);
  me uuid := (select auth.uid());
  res jsonb;
begin
  if role is null then raise exception 'not_allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'bad_period'; end if;
  if p_by not in ('', 'src', 'setter', 'closer') then raise exception 'bad_by'; end if;

  with j as (
    select case p_by when 'src' then l.src
                     when 'setter' then coalesce(l.setter::text, '')
                     when 'closer' then coalesce(l.closer::text, '') else '' end as k,
           k.accepted_at as at,
           k.ended_at,
           coalesce(k.ended_by, '') as ended_by
      from public.coach_leads l
      join public.coach_links k on k.id = l.link_id
     where l.ws = p_ws and l.merged_into is null
       and k.accepted_at is not null and k.client_id <> k.coach_id
       and k.accepted_at >= p_from::timestamptz and k.accepted_at < (p_to + 1)::timestamptz
       and (role = 'owner' or me in (l.setter, l.closer))
  )
  select coalesce(jsonb_agg(jsonb_build_object('k', r.k, 'joined', r.joined, 'due', r.due, 'stayed', r.stayed) order by r.joined desc), '[]'::jsonb)
    into res
    from (
      select k,
             count(*)::int as joined,
             count(*) filter (where at + interval '90 days' <= now())::int as due,
             count(*) filter (where at + interval '90 days' <= now()
                                and (ended_at is null or ended_at >= at + interval '90 days' or ended_by = 'move'))::int as stayed
        from j group by k
    ) r;
  return jsonb_build_object('from', p_from, 'to', p_to, 'by', p_by, 'days', 90, 'rows', res);
end;
$$;
revoke all on function public.sales_stay(uuid, date, date, text) from public, anon;
grant execute on function public.sales_stay(uuid, date, date, text) to authenticated;
