-- Sales: what stood in the way, counted. The reasons leads were lost and the objections raised on calls in a
-- period, as counts by their fixed words: never a lead's name, a note or anything said. The report draws it.
-- A setter or closer is given the counts of their own leads and calls only, as sales_figures does.

create function public.sales_why(p_ws uuid, p_from date, p_to date) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  role text := public.sales_role(p_ws);
  me uuid := (select auth.uid());
  zone text := coalesce((select nullif(s.body ->> 'tz', '') from public.coach_sales_settings s where s.ws = p_ws), 'Europe/Dublin');
  t0 timestamptz;
  t1 timestamptz;
begin
  if role is null then raise exception 'not_allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'bad_period'; end if;
  begin
    t0 := (p_from::timestamp at time zone zone);
  exception when others then
    zone := 'Europe/Dublin';
    t0 := (p_from::timestamp at time zone zone);
  end;
  t1 := ((p_to + 1)::timestamp at time zone zone);
  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'lost', coalesce((select jsonb_agg(jsonb_build_object('k', x.k, 'n', x.n) order by x.n desc, x.k)
      from (select l.lost_reason as k, count(*)::int as n
              from public.coach_leads l
             where l.ws = p_ws and l.merged_into is null and l.kind = 'lost' and l.lost_reason <> ''
               and l.stage_at >= t0 and l.stage_at < t1
               and (role = 'owner' or me in (l.setter, l.closer))
             group by 1) x), '[]'::jsonb),
    'obj', coalesce((select jsonb_agg(jsonb_build_object('k', x.k, 'n', x.n) order by x.n desc, x.k)
      from (select o.k, count(distinct c.id)::int as n
              from public.coach_calls c
              join public.coach_leads l on l.id = c.lead_id
              cross join lateral jsonb_array_elements_text(
                case when jsonb_typeof(c.body -> 'obj') = 'array' then c.body -> 'obj' else '[]'::jsonb end) o(k)
             where c.ws = p_ws and l.merged_into is null and c.cancelled_at is null
               and c.starts_at >= t0 and c.starts_at < t1 and char_length(o.k) between 1 and 24
               and (role = 'owner' or me in (c.setter, c.closer))
             group by 1) x), '[]'::jsonb));
end;
$$;
revoke all on function public.sales_why(uuid, date, date) from public, anon;
grant execute on function public.sales_why(uuid, date, date) to authenticated;

-- ---------- after they book: the coach's own line on how to prepare, and one link of their own ----------
-- Kept in the workspace's settings (pub.after, pub.afterLink). The lead's page shows the line as text and the
-- link as a link: nothing is fetched from the other site, and nothing plays until the person opens it.
create function public.sales_pub_after(p_ws uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select case when a.line = '' and a.link = '' then null else jsonb_build_object('line', a.line, 'link', a.link) end
    from (select left(btrim(coalesce(st #>> '{pub,after}', '')), 300) as line,
                 case when coalesce(st #>> '{pub,afterLink}', '') ~ '^https://[^\s<>"'']{4,250}$'
                      then st #>> '{pub,afterLink}' else '' end as link
            from (select public.sales_settings(p_ws) as st) s) a;
$$;
revoke all on function public.sales_pub_after(uuid) from public, anon, authenticated;

create or replace function public.sales_pub_page(p_slug text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  pg public.coach_pages;
  st jsonb;
begin
  select * into pg from public.coach_pages p where p.slug = lower(btrim(coalesce(p_slug, '')));
  if pg.coach_id is null then return jsonb_build_object('error', 'not_found'); end if;
  if not public.sales_pub_on(pg.coach_id) then return jsonb_build_object('error', 'off', 'name', pg.name); end if;
  st := public.sales_settings(pg.coach_id);
  return jsonb_build_object(
    'name', pg.name, 'photo', pg.photo, 'tz', public.sales_tz(st #>> '{calls,tz}'),
    'intro', left(coalesce(st #>> '{pub,intro}', ''), 400),
    'after', public.sales_pub_after(pg.coach_id),
    'types', coalesce((select jsonb_agg(jsonb_build_object('id', t ->> 'id', 'n', t ->> 'n', 'mins', (t ->> 'mins')::int,
                 'where', t ->> 'where', 'ahead', (t ->> 'ahead')::int,
                 'qs', public.sales_pub_qs(pg.coach_id, t -> 'qs')) order by i)
               from jsonb_array_elements(case when jsonb_typeof(st #> '{calls,types}') = 'array'
                      then st #> '{calls,types}' else '[]'::jsonb end) with ordinality as w(x, i),
               lateral (select public.sales_call_type(pg.coach_id, x ->> 'id') as t) z
              where t is not null and (t ->> 'pub')::boolean), '[]'::jsonb),
    'enquiry', case when coalesce(st #>> '{pub,form}', '') = 'true'
                 then jsonb_build_object('qs', public.sales_pub_qs(pg.coach_id, st #> '{pub,qs}')) end);
end;
$$;

create or replace function public.sales_pub_call(p_key text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coach_calls;
begin
  if not public.sales_pub_live() then return jsonb_build_object('error', 'off'); end if;
  select * into c from public.coach_calls x where x.id = public.sales_call_by_key(p_key);
  if c.id is null then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('n', coalesce(c.body ->> 'n', 'Call'), 'at', c.starts_at, 'mins', c.mins,
    'where', coalesce(c.body ->> 'where', ''), 'link', coalesce(c.body ->> 'link', ''),
    'cancelled', c.cancelled_at is not null, 'done', c.outcome is not null or c.starts_at + make_interval(mins => c.mins) < now(),
    'type', c.type,
    'coach', (select g.name from public.coach_pages g where g.coach_id = c.ws),
    'photo', (select g.photo from public.coach_pages g where g.coach_id = c.ws),
    'tz', public.sales_tz(public.sales_settings(c.ws) #>> '{calls,tz}'),
    'after', public.sales_pub_after(c.ws),
    'first', (select l.first from public.coach_leads l where l.id = c.lead_id));
end;
$$;
