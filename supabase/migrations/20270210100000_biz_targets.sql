-- Coach Command's targets and settings, kept by the server (round 2 of "Coach Command, built for real: the plan",
-- https://claude.ai/artifact/MA2td8j73a1ftGtXhDZ3UU). Until now they lived in the coach's own record (CO.biz); the
-- app carries them over once (biz_targets_put from what it held) and keeps a copy on the device.
--
-- A workspace (ws) is the owning coach's user id, as in Sales. Nobody reads either table through the API:
--   biz_targets_get(p_ws)   the owner, or anyone with a Sales seat in that workspace (the Sales report reads them)
--   biz_targets_put(set, tg) the owner only; the whole list each time, as bizkpi.js's targetPut leaves it
-- The rule that a graded week or month keeps its target is the server's too: a target that started before the
-- week or month now running (in the workspace's time zone) can never be changed or taken away.

create table public.biz_settings (
  ws uuid primary key references auth.users (id) on delete cascade,
  on_pct integer not null default 100 check (on_pct between 1 and 200),
  close_pct integer not null default 80 check (close_pct >= 1 and close_pct < on_pct),
  days smallint[] not null default array[0, 1, 2, 3, 4]::smallint[]
    check (cardinality(days) between 1 and 7 and days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  cur text not null default 'EUR' check (cur ~ '^[A-Z]{3}$'),
  tz text not null default 'Europe/Dublin' check (length(tz) <= 40),
  updated_at timestamptz not null default now()
);

create table public.biz_targets (
  ws uuid not null references auth.users (id) on delete cascade,
  k text not null check (k ~ '^[a-z][a-zA-Z0-9_]{0,23}$'),
  per text not null check (per in ('w', 'm')),
  v numeric not null check (v >= 0 and v <= 1000000000),
  from_d date not null,
  set_at timestamptz not null default now(),
  primary key (ws, k, per, from_d)
);

alter table public.biz_settings enable row level security;
alter table public.biz_targets enable row level security;
revoke all on public.biz_settings, public.biz_targets from public, anon, authenticated;

-- The first day of the week (Monday) and of the month running now, in the workspace's time zone.
create function public.biz_now(p_ws uuid) returns table (wk date, mo date)
  language sql stable security definer set search_path = ''
as $$
  select date_trunc('week', d)::date, date_trunc('month', d)::date
    from (select (now() at time zone coalesce((select s.tz from public.biz_settings s where s.ws = p_ws),
                                              'Europe/Dublin'))::date as d) x
$$;
revoke all on function public.biz_now(uuid) from public, anon, authenticated;

create function public.biz_targets_get(p_ws uuid default null) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  w uuid := coalesce(p_ws, me);
  s public.biz_settings;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if w <> me and public.sales_role(w) is null then raise exception 'not_yours'; end if;
  select * into s from public.biz_settings where ws = w;
  return jsonb_build_object(
    'set', case when s.ws is null then null else jsonb_build_object(
      'on', s.on_pct, 'close', s.close_pct, 'days', to_jsonb(s.days), 'cur', s.cur, 'tz', s.tz) end,
    'tg', coalesce((select jsonb_agg(jsonb_build_object('k', t.k, 'per', t.per, 'v', t.v, 'from', t.from_d)
                                     order by t.from_d, t.k, t.per)
                      from public.biz_targets t where t.ws = w), '[]'::jsonb),
    'at', (select greatest(max(t.set_at), s.updated_at) from public.biz_targets t where t.ws = w));
end;
$$;
revoke all on function public.biz_targets_get(uuid) from public, anon;
grant execute on function public.biz_targets_get(uuid) to authenticated;

-- the rows of a list sent to biz_targets_put, already checked there
create function public.biz_tg_rows(p_tg jsonb) returns table (k text, per text, v numeric, from_d date)
  language sql immutable set search_path = ''
as $$
  select t ->> 'k', t ->> 'per', (t ->> 'v')::numeric, (t ->> 'from')::date from jsonb_array_elements(p_tg) t
$$;
revoke all on function public.biz_tg_rows(jsonb) from public, anon, authenticated;

-- p_set: { on, close, days, cur, tz } or null to leave the settings as they are.
-- p_tg: [{ k, per, v, from }], at most 200; a week's from is a Monday, a month's the 1st.
create function public.biz_targets_put(p_set jsonb, p_tg jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  nw record;
  t jsonb;
  d date;
  v numeric;
  on_p integer;
  cl_p integer;
  dy smallint[];
  fresh boolean;
begin
  if me is null then raise exception 'not_signed_in'; end if;

  if p_set is not null and jsonb_typeof(p_set) = 'object' then
    on_p := coalesce((p_set ->> 'on')::numeric, 100)::integer;
    cl_p := coalesce((p_set ->> 'close')::numeric, 80)::integer;
    if on_p not between 1 and 200 then raise exception 'bad_setting'; end if;
    cl_p := least(greatest(cl_p, 1), on_p - 1);
    select coalesce(array_agg(distinct x::smallint order by x::smallint), array[]::smallint[]) into dy
      from jsonb_array_elements_text(coalesce(p_set -> 'days', '[]'::jsonb)) x;
    if cardinality(dy) = 0 or not dy <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[] then raise exception 'bad_setting'; end if;
    if coalesce(p_set ->> 'cur', '') !~ '^[A-Z]{3}$' then raise exception 'bad_setting'; end if;
    if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_set ->> 'tz') then
      raise exception 'bad_time_zone';
    end if;
    insert into public.biz_settings as s (ws, on_pct, close_pct, days, cur, tz, updated_at)
      values (me, on_p, greatest(cl_p, 1), dy, p_set ->> 'cur', p_set ->> 'tz', now())
      on conflict (ws) do update set on_pct = excluded.on_pct, close_pct = excluded.close_pct, days = excluded.days,
        cur = excluded.cur, tz = excluded.tz, updated_at = now();
  end if;

  if p_tg is null then return public.biz_targets_get(me); end if;
  if jsonb_typeof(p_tg) <> 'array' or jsonb_array_length(p_tg) > 200 then raise exception 'bad_targets'; end if;

  for t in select * from jsonb_array_elements(p_tg) loop
    begin
      d := (t ->> 'from')::date;
      v := (t ->> 'v')::numeric;
    exception when others then raise exception 'bad_targets';
    end;
    if coalesce(t ->> 'k', '') !~ '^[a-z][a-zA-Z0-9_]{0,23}$' or coalesce(t ->> 'per', '') not in ('w', 'm')
       or v is null or v < 0 or v > 1000000000 or d is null
       or (t ->> 'per' = 'w' and extract(isodow from d) <> 1)
       or (t ->> 'per' = 'm' and extract(day from d) <> 1) then
      raise exception 'bad_targets';
    end if;
  end loop;
  if exists (select 1 from public.biz_tg_rows(p_tg) group by k, per, from_d having count(*) > 1) then
    raise exception 'bad_targets';
  end if;
  fresh := not exists (select 1 from public.biz_targets o where o.ws = me);

  -- what has graded a week or month already stays exactly as it was
  select * into nw from public.biz_now(me);
  if exists (
    select 1 from public.biz_targets o
     where o.ws = me and o.from_d < case o.per when 'w' then nw.wk else nw.mo end
       and not exists (select 1 from public.biz_tg_rows(p_tg) n
                        where n.k = o.k and n.per = o.per and n.from_d = o.from_d and n.v = o.v)
  ) or exists (
    select 1 from public.biz_tg_rows(p_tg) n
     where not fresh and n.from_d < case n.per when 'w' then nw.wk else nw.mo end
       and not exists (select 1 from public.biz_targets o
                        where o.ws = me and o.k = n.k and o.per = n.per and o.from_d = n.from_d)
       -- once targets are kept here a new one counts from the period running, never one gone by; the first
       -- put of all is the app carrying over what it already held, which may go back further
  ) then
    raise exception 'past_target';
  end if;

  delete from public.biz_targets o
   where o.ws = me
     and not exists (select 1 from public.biz_tg_rows(p_tg) n
                      where n.k = o.k and n.per = o.per and n.from_d = o.from_d and n.v = o.v);
  insert into public.biz_targets (ws, k, per, v, from_d)
    select me, n.k, n.per, n.v, n.from_d from public.biz_tg_rows(p_tg) n
    on conflict (ws, k, per, from_d) do nothing;

  return public.biz_targets_get(me);
end;
$$;
revoke all on function public.biz_targets_put(jsonb, jsonb) from public, anon;
grant execute on function public.biz_targets_put(jsonb, jsonb) to authenticated;
