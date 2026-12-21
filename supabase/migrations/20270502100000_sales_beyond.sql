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

-- The package page a lead opens (decision 6: web only, behind sales_public): lead.html?o=<page address>&p=<package id>.
-- Only a package the owner put on a page (body.offers[].page), with its own line and points, how many months, and
-- its price only where the owner chose to show it (offers[].price). Never the deposit, the instalments, the payment
-- link, the package it starts or anything of a lead. Its buttons are the coach's own booking page and enquiry form.
create or replace function public.sales_pub_offer(p_slug text, p_offer text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  pg public.coach_pages;
  st jsonb;
  o jsonb;
  book text;
begin
  select * into pg from public.coach_pages p where p.slug = lower(btrim(coalesce(p_slug, '')));
  if pg.coach_id is null then return jsonb_build_object('error', 'not_found'); end if;
  if not public.sales_pub_on(pg.coach_id) then return jsonb_build_object('error', 'off', 'name', pg.name); end if;
  st := public.sales_settings(pg.coach_id);
  select x into o
    from jsonb_array_elements(case when jsonb_typeof(st -> 'offers') = 'array' then st -> 'offers' else '[]'::jsonb end) x
   where x ->> 'id' = coalesce(p_offer, '') and coalesce(x ->> 'page', '') = 'true'
   limit 1;
  if o is null then return jsonb_build_object('error', 'no_offer', 'name', pg.name); end if;
  select t ->> 'id' into book
    from jsonb_array_elements(case when jsonb_typeof(st #> '{calls,types}') = 'array'
           then st #> '{calls,types}' else '[]'::jsonb end) with ordinality as w(x, i),
         lateral (select public.sales_call_type(pg.coach_id, x ->> 'id') as t) z
   where t is not null and (t ->> 'pub')::boolean
   order by i limit 1;
  return jsonb_build_object(
    'name', pg.name, 'photo', pg.photo,
    'offer', jsonb_build_object(
      'id', o ->> 'id', 'n', left(coalesce(o ->> 'n', ''), 60),
      'about', left(coalesce(o ->> 'about', ''), 400),
      'points', coalesce((select jsonb_agg(left(p #>> '{}', 120) order by i)
                            from jsonb_array_elements(case when jsonb_typeof(o -> 'points') = 'array'
                                   then o -> 'points' else '[]'::jsonb end) with ordinality as q(p, i)
                           where jsonb_typeof(p) = 'string' and btrim(p #>> '{}') <> '' and i <= 6), '[]'::jsonb),
      'months', case when (o ->> 'months') ~ '^[0-9]{1,2}$' then (o ->> 'months')::int end,
      'price', case when coalesce(o ->> 'price', '') = 'true' and (o ->> 'value') ~ '^[0-9]+(\.[0-9]{1,2})?$'
                    then (o ->> 'value')::numeric end,
      'cur', coalesce(nullif(st ->> 'cur', ''), 'EUR')),
    'book', book,
    'enquiry', coalesce(st #>> '{pub,form}', '') = 'true');
end;
$$;
revoke all on function public.sales_pub_offer(text, text) from public;
grant execute on function public.sales_pub_offer(text, text) to anon, authenticated;
