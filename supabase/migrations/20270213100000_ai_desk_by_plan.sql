-- A coach's Ember AI desk allowance follows the plan's own row (owner's approval, 15 December 2026, of "Ember AI
-- allowances and limits: the plan": https://claude.ai/artifact/Wz5UwAM8vZad1vHDifH41R, decision 1).
--
-- The plans became rows of ember_plans (20270113110000_ember_plans.sql), so a plan can be added or renamed
-- without a release. The desk figure a day is now looked up in the ai_limits setting by the plan's key, whatever
-- it is: a plan with no figure of its own takes the figure for every coach (desk.none), never no limit. Ember's
-- first three keep their own figures (100, 150, 250) until an admin changes them. Limits apply as the client
-- limit does, through coach_limits_for: only once the owner switches them on, and only to someone who can choose
-- a plan or has one. An admin's screen is told the plans, to show a figure for each.
-- Keep in step with deskAllowance and cleanLimits in supabase/functions/_shared/ai-limits.js.

create or replace function public.ai_desk_of(p_user uuid) returns integer
  language plpgsql stable security definer set search_path = ''
as $$
declare
  v jsonb := public.ai_limits_raw();
  every integer := public.ai_lim_int(v -> 'desk' -> 'none', 150);
  tier text;
begin
  if public.ai_seat_of(p_user) is not null then return public.ai_lim_int(v -> 'seat', 40); end if;
  if not public.ai_is_coach(p_user) then return -1; end if;
  if public.coach_limits_for(p_user) then
    tier := public.coach_plan_now(p_user) ->> 'tier';
  end if;
  if tier is null or tier = 'none' then return every; end if;
  return public.ai_lim_int(v -> 'desk' -> tier,
    case tier when 'starter' then 100 when 'pro' then 150 when 'unlimited' then 250 else every end);
end;
$$;
revoke all on function public.ai_desk_of(uuid) from public, anon, authenticated;
grant execute on function public.ai_desk_of(uuid) to service_role;

-- The admin's figures, now with the plans (key, name, on sale) so each has a row. Never anything about a person.
create or replace function public.ai_admin_today() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare d date := (now() at time zone 'utc')::date;
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  return jsonb_build_object(
    'day', d,
    'limits', public.ai_limits_raw(),
    'tiers', coalesce((
      select jsonb_agg(jsonb_build_object('tier', p.tier, 'name', p.name, 'on_sale', p.on_sale) order by p.sort, p.amount)
        from public.ember_plans p
    ), '[]'::jsonb),
    'spend', jsonb_build_object('coach', public.ai_spend_side(d, 'coach'), 'me', public.ai_spend_side(d, 'me')),
    'people', jsonb_build_object(
      'coach', (select count(distinct k.user_id) from public.ai_usage_kinds k where k.day = d and k.side = 'coach'),
      'me', (select count(distinct k.user_id) from public.ai_usage_kinds k where k.day = d and k.side = 'me')),
    'month', coalesce((
      select jsonb_agg(jsonb_build_object('task', x.task, 'kind', x.kind, 'side', x.side, 'calls', x.n,
                                          'cost', round(x.c, 4)) order by x.c desc)
        from (select k.task, min(k.kind) kind, min(k.side) side, sum(k.calls)::integer n, sum(k.cost_usd) c
                from public.ai_usage_kinds k where k.day >= date_trunc('month', d)::date group by k.task) x
    ), '[]'::jsonb),
    'warned', coalesce((select jsonb_agg(w.side) from public.ai_warnings w where w.day = d), '[]'::jsonb)
  );
end;
$$;

-- More plans make the setting longer; it is still one small object.
create or replace function public.ai_admin_set(p jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 4000 then raise exception 'bad_limits'; end if;
  insert into public.ember_settings (key, value, updated_at) values ('ai_limits', p, now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
end;
$$;
