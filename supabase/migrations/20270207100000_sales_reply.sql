-- Sales, the researched feature set (wave A): time to first reply, and the show rate said exactly.
--   * A lead's first reply is the first thing the team did for them: a conversation logged from the team's
--     side (or pasted), or a call booked. first_touch already keeps the first; a booked call now sets it too.
--   * How long that took is counted in working time only: the owner's replying hours (settings body
--     `reply`: { mins, days, from, to }; Monday is 0; Monday to Friday 09:00 to 18:00 until set), in the
--     workspace's time zone. The clock stands still outside them.
--   * sales_figures gains `noshow` (calls due whose answer was a no show), `replied` (leads of the period
--     with a first reply, leaving out people imported or carried over, whose arrival was not seen) and
--     `replyMed` (the median working minutes to that reply; null when nobody was answered). Every other
--     key is as it was. The show rate is showed out of showed and no shows: a call still to come, or one
--     with no answer yet, is in neither.

-- The owner's replying hours, made safe whatever the settings hold.
create function public.sales_reply_set(p_ws uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  with s as (select coalesce((select x.body from public.coach_sales_settings x where x.ws = p_ws), '{}'::jsonb) as b),
  r as (select case when jsonb_typeof(b -> 'reply') = 'object' then b -> 'reply' else '{}'::jsonb end as r,
               coalesce(nullif(b #>> '{calls,tz}', ''), nullif(b ->> 'tz', ''), 'Europe/Dublin') as tz from s)
  select jsonb_build_object(
    'mins', least(greatest(coalesce(nullif(regexp_replace(coalesce(r ->> 'mins', ''), '\D', '', 'g'), '')::int, 60), 5), 2880),
    'days', case when jsonb_typeof(r -> 'days') = 'array' and exists (
                   select 1 from jsonb_array_elements(r -> 'days') d where d::text in ('0','1','2','3','4','5','6'))
                 then (select jsonb_agg(distinct d) from jsonb_array_elements(r -> 'days') d where d::text in ('0','1','2','3','4','5','6'))
                 else '[0,1,2,3,4]'::jsonb end,
    'from', case when coalesce(r ->> 'from', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                  and coalesce(r ->> 'to', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and (r ->> 'from') < (r ->> 'to')
                 then r ->> 'from' else '09:00' end,
    'to',   case when coalesce(r ->> 'from', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                  and coalesce(r ->> 'to', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and (r ->> 'from') < (r ->> 'to')
                 then r ->> 'to' else '18:00' end,
    'tz', public.sales_tz(tz))
  from r;
$$;
revoke all on function public.sales_reply_set(uuid) from public, anon, authenticated;

-- Working minutes between two moments, by the owner's replying hours. At most 60 days are walked.
create function public.sales_work_mins(p_ws uuid, p_a timestamptz, p_b timestamptz) returns integer
  language plpgsql stable security definer set search_path = ''
as $$
declare
  st jsonb := public.sales_reply_set(p_ws);
  tz text := st ->> 'tz';
  a time := (st ->> 'from')::time;
  b time := (st ->> 'to')::time;
  d date;
  d0 date;
  s timestamptz;
  e timestamptz;
  n numeric := 0;
begin
  if p_a is null or p_b is null or p_b <= p_a then return 0; end if;
  d0 := (p_a at time zone tz)::date;
  for d in select g::date from generate_series(d0::timestamp, least((p_b at time zone tz)::date, d0 + 60)::timestamp, interval '1 day') g
  loop
    continue when not (st -> 'days') @> to_jsonb(extract(isodow from d)::int - 1);
    s := greatest((d + a) at time zone tz, p_a);
    e := least((d + b) at time zone tz, p_b);
    if e > s then n := n + extract(epoch from e - s) / 60; end if;
  end loop;
  return round(n)::integer;
end;
$$;
revoke all on function public.sales_work_mins(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- A call the team booked for someone nobody had answered yet is their first reply. A call the person booked
-- themselves is not: the team has done nothing yet, and it would make the time to first reply look quicker.
create function public.sales_on_call_first() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(new.body ->> 'by', '') = 'lead' then return null; end if;
  update public.coach_leads set first_touch = new.booked_at
   where id = new.lead_id and first_touch is null;
  return null;
end;
$$;
revoke all on function public.sales_on_call_first() from public, anon, authenticated;
create trigger coach_calls_first_touch after insert on public.coach_calls
  for each row execute function public.sales_on_call_first();

create or replace function public.sales_figures(p_ws uuid, p_from date, p_to date, p_by text default '') returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  role text := public.sales_role(p_ws);
  me uuid := (select auth.uid());
  zone text := coalesce((select nullif(s.body ->> 'tz', '') from public.coach_sales_settings s where s.ws = p_ws), 'Europe/Dublin');
  t0 timestamptz;
  t1 timestamptz;
  res jsonb;
begin
  if role is null then raise exception 'not_allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'bad_period'; end if;
  if p_by not in ('', 'src', 'setter', 'closer') then raise exception 'bad_by'; end if;
  begin
    t0 := (p_from::timestamp at time zone zone);
  exception when others then
    zone := 'Europe/Dublin';
    t0 := (p_from::timestamp at time zone zone);
  end;
  t1 := ((p_to + 1)::timestamp at time zone zone);

  with
  -- a seat reads only its own rows; the owner reads all
  ld as (
    select l.*, case p_by when 'src' then l.src when 'setter' then coalesce(l.setter::text, '')
                          when 'closer' then coalesce(l.closer::text, '') else '' end as k
      from public.coach_leads l
     where l.ws = p_ws and l.merged_into is null
       and (role = 'owner' or me in (l.setter, l.closer))
  ),
  cl as (
    select c.*, case p_by when 'src' then l.src when 'setter' then coalesce(c.setter::text, '')
                          when 'closer' then coalesce(c.closer::text, '') else '' end as k
      from public.coach_calls c join public.coach_leads l on l.id = c.lead_id
     where c.ws = p_ws and l.merged_into is null and (role = 'owner' or me in (c.setter, c.closer))
  ),
  sl as (
    select s.*, case p_by when 'src' then l.src when 'setter' then coalesce(s.setter::text, '')
                          when 'closer' then coalesce(s.closer::text, '') else '' end as k
      from public.coach_sales s join public.coach_leads l on l.id = s.lead_id
     where s.ws = p_ws and s.void_at is null and l.merged_into is null
       and (role = 'owner' or me in (s.setter, s.closer))
  ),
  first_show as (
    select distinct on (c.lead_id) c.lead_id, c.starts_at, c.k
      from cl c where c.outcome = 'showed' order by c.lead_id, c.starts_at
  ),
  keys as (
    select k from ld union select k from cl union select k from sl
  ),
  rows as (
    select q.k,
      (select count(*) from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1) as leads,
      (select count(*) from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1 and ld.first_touch is not null) as contacted,
      (select count(*) from cl where cl.k = q.k and cl.booked_at >= t0 and cl.booked_at < t1) as booked,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null) as due,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null and cl.outcome = 'showed') as showed,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null
          and cl.outcome is null and cl.starts_at < now()) as noout,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null and cl.outcome = 'no_show') as noshow,
      (select count(*) from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1 and ld.first_touch is not null
          and not ld.imported and ld.old is null) as replied,
      (select round(percentile_cont(0.5) within group (order by public.sales_work_mins(p_ws, ld.created_at, ld.first_touch)))
         from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1 and ld.first_touch is not null
          and not ld.imported and ld.old is null) as reply_med,
      (select count(*) from first_show f where f.k = q.k and f.starts_at >= t0 and f.starts_at < t1) as showed_leads,
      (select count(*) from first_show f where f.k = q.k and f.starts_at >= t0 and f.starts_at < t1
          and exists (select 1 from sl where sl.lead_id = f.lead_id)) as won_of_showed,
      (select count(*) from sl where sl.k = q.k and sl.won_at >= t0 and sl.won_at < t1) as won,
      (select coalesce(sum(sl.value), 0) from sl where sl.k = q.k and sl.won_at >= t0 and sl.won_at < t1) as contracted,
      (select coalesce(sum(p.amount), 0) from public.coach_sale_payments p join sl on sl.id = p.sale_id
        where sl.k = q.k and p.paid_on between p_from and p_to) as collected,
      (select coalesce(sum(p.amount), 0) from public.coach_sale_payments p join sl on sl.id = p.sale_id
        where sl.k = q.k and p.paid_on between p_from and p_to and p.amount < 0) as refunds,
      (select coalesce(sum(ld.value), 0) from ld where ld.k = q.k and ld.kind in ('booked', 'showed', 'offer')) as pipeline
    from keys q
  )
  select coalesce(jsonb_agg(jsonb_build_object('k', r.k, 'leads', r.leads, 'contacted', r.contacted, 'booked', r.booked,
      'due', r.due, 'showed', r.showed, 'noout', r.noout, 'noshow', r.noshow, 'replied', r.replied, 'replyMed', r.reply_med, 'showedLeads', r.showed_leads, 'wonOfShowed', r.won_of_showed,
      'won', r.won, 'contracted', r.contracted, 'collected', r.collected, 'refunds', r.refunds, 'pipeline', r.pipeline)
      order by r.leads desc, r.k), '[]'::jsonb)
    into res from rows r;
  -- someone in a seat sees money only when the owner has switched that on
  if not public.sales_money(p_ws) then
    select coalesce(jsonb_agg(x - 'contracted' - 'collected' - 'refunds' - 'pipeline'), '[]'::jsonb)
      into res from jsonb_array_elements(res) x;
  end if;
  return jsonb_build_object('from', p_from, 'to', p_to, 'by', p_by, 'tz', zone, 'rows', res);
end;
$$;
