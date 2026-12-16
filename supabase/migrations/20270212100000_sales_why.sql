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
