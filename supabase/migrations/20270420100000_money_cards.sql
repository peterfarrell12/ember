-- Money, wave C of "Money: the research and the improved feature set" (16 December 2026), built on 21 December
-- 2026 at the owner's word ("everything built") to the report's recommendations, with nothing switched on that
-- needs a key the owner has not added.
--
--   C1  card payments from clients are for testers first: ember_settings `client_pay` ('off', 'testers', 'on',
--       starting 'testers') and ember_pay_testers, added to by the owner in SQL, as plan_sales is. The pay function
--       also needs Stripe's keys and the Connect webhook secret, so until those are set nothing can go live.
--   C2  Ask to pay from a term or from one part of a sale's payment plan: a request names the term, or the sale and
--       the part (pay_requests.part_ref); the pay function reads what to ask for with pay_ask_facts, never from the
--       app, so the amount asked is the one Money holds.
--   C3  a part paid through Stripe is that part paid: the ledger files it as a sale's payment with the part's ref,
--       and the one schedule of what is owed takes it off that part.
--       A term's fee can be asked for every 4 weeks, 3, 6 or 12 months (pay_requests.every_n, every 'year').
--   $2  (the gap Hawkeye's seams pass found) a won sale starts the client's term when they accept, where the coach
--       has not set one: from the offer's fee and how often, or a sale paid in one go, as saleTerm in terms.js.
--   A7  the admin's card says who may take card payments.
--
-- The rules that still hold: only Stripe's signed notice marks anything paid; nobody reads these tables through
-- the API; no amount is in a notification; nothing here is sent to a client but what they are asked to pay.

-- ---------- C1: who may take card payments from clients ----------
insert into public.ember_settings (key, value) values ('client_pay', '"testers"'::jsonb) on conflict (key) do nothing;

create table public.ember_pay_testers (
  user_id  uuid primary key references auth.users on delete cascade,
  note     text not null default '' check (char_length(note) <= 200),
  added_at timestamptz not null default now()
);
alter table public.ember_pay_testers enable row level security;
revoke all on public.ember_pay_testers from anon, authenticated;

-- May this coach take card payments from clients through Ember? 'on' is everyone, and is for live keys only.
create function public.client_pay_for(p_user uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select case coalesce((select s.value #>> '{}' from public.ember_settings s where s.key = 'client_pay'), 'off')
    when 'on' then true
    when 'testers' then exists (select 1 from public.ember_pay_testers t where t.user_id = p_user)
    else false end;
$$;
revoke all on function public.client_pay_for(uuid) from public, anon, authenticated;
grant execute on function public.client_pay_for(uuid) to service_role;

-- ---------- C2: a request names what it pays ----------
alter table public.pay_requests
  add column part_ref text check (part_ref is null or part_ref ~ '^[A-Za-z0-9_-]{1,24}$'),
  add column every_n smallint not null default 1 check (every_n between 1 and 12),
  -- a card subscription follows its term: it stops at a fixed term's end (stop_on), and one that replaces a
  -- stopped request for the same client starts when what they already paid for runs out (from_at)
  add column stop_on date,
  add column from_at timestamptz;
alter table public.pay_requests drop constraint if exists pay_requests_every_check;
alter table public.pay_requests add constraint pay_requests_every_check check (every in ('once', 'week', 'month', 'year'));
create index pay_requests_part on public.pay_requests (sale_id, part_ref) where part_ref is not null;

-- What the pay function asks for, read here so the amount is the one Money holds (service role only).
--   a term: { k: 'term', name, link_id, fee, currency, every }      only an open term with a fee
--   a part: { k: 'part', name, link_id, left, currency, due, ref }  only a part with something left to pay
-- Anything else is null.
create function public.pay_ask_facts(p_coach uuid, p_term uuid, p_sale uuid, p_ref text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  t public.client_terms;
  o record;
  v_link uuid;
begin
  if p_term is not null then
    select * into t from public.client_terms x
      where x.id = p_term and x.coach_id = p_coach and x.ended_on is null and coalesce(x.fee, 0) > 0;
    if t.id is null then return null; end if;
    return jsonb_build_object('k', 'term', 'name', t.name, 'link_id', t.link_id, 'fee', t.fee,
      'currency', t.currency, 'every', t.every,
      'ends_on', case when t.kind <> 'rolling' and t.every <> 'full' then t.ends_on end);
  end if;
  if p_sale is null or coalesce(p_ref, '') = '' then return null; end if;
  select * into o from public.money_owed_core(p_coach, (now() at time zone 'Europe/Dublin')::date + 3650) x
    where x.k = 'part' and x.id = p_sale and x.ref = p_ref;
  if o.id is null or o.lft <= 0 then return null; end if;
  select l.link_id into v_link from public.coach_sales s join public.coach_leads l on l.id = s.lead_id
    where s.id = p_sale and s.ws = p_coach;
  return jsonb_build_object('k', 'part', 'name', o.name, 'link_id', v_link, 'left', o.lft, 'currency', o.currency,
    'due', o.due, 'ref', o.ref);
end;
$$;
revoke all on function public.pay_ask_facts(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.pay_ask_facts(uuid, uuid, uuid, text) to service_role;

-- Card requests whose term has closed (paused, its fee changed, renewed or left) or gone, still open or being paid:
-- the pay function stops each at the end of what is paid for (service role only).
create function public.pay_term_stale(p_coach uuid) returns setof uuid
  language sql stable security definer set search_path = ''
as $$
  select q.id from public.pay_requests q
    left join public.client_terms t on t.id = q.term_id
    where q.coach_id = p_coach and q.term_id is not null and (q.status in ('open', 'active', 'late') or (q.status = 'cancelling' and q.stop_on is not null))
      and (t.id is null or t.ended_on is not null);
$$;
revoke all on function public.pay_term_stale(uuid) from public, anon, authenticated;
grant execute on function public.pay_term_stale(uuid) to service_role;

-- ---------- C3: the ledger and the schedule know a part paid by card ----------
-- As 20270415100000, except that a Stripe payment for one part of a sale's plan is a sale's payment with that
-- part's ref (a refund of it too), not a fee.
create or replace function public.money_ledger_core(p_ws uuid)
  returns table (id text, src text, kind text, paid_on date, amount numeric, currency text, client_ref text,
                 term_id uuid, sale_id uuid, lead_id uuid, who text, how text, ref text, note text, at timestamptz)
  language sql stable security definer set search_path = ''
as $$
  select x.id::text, 'typed'::text, x.kind, x.paid_on, x.amount, x.currency,
         coalesce(x.client_ref, l.link_id::text,
           (select t.client_ref from public.client_terms t where t.sale_id = x.sale_id and t.coach_id = p_ws
              order by t.starts_on limit 1)),
         x.term_id, x.sale_id, s.lead_id,
         case when l.id is not null then btrim(l.first || ' ' || l.last) end,
         x.how, x.ref, x.note, x.created_at
    from public.coach_sale_payments x
    left join public.coach_sales s on s.id = x.sale_id
    left join public.coach_leads l on l.id = s.lead_id
    where x.ws = p_ws
  union all
  select r.id, 'stripe'::text, case when q.part_ref is not null then 'sale' else 'fee' end,
         (r.at at time zone 'Europe/Dublin')::date, r.amount / 100.0,
         upper(r.currency), coalesce(q.link_id::text, pl.link_id::text),
         case when q.part_ref is null then coalesce(q.term_id, public.money_term_at(p_ws, q.link_id::text,
           upper(r.currency), (r.at at time zone 'Europe/Dublin')::date)) end,
         q.sale_id, ps.lead_id, coalesce(case when pl.id is not null then btrim(pl.first || ' ' || pl.last) end, q.name),
         'stripe'::text, q.part_ref, null::text, r.at
    from public.pay_receipts r
    left join public.pay_requests q on q.id = r.request_id
    left join public.coach_sales ps on ps.id = q.sale_id and q.part_ref is not null
    left join public.coach_leads pl on pl.id = ps.lead_id
    where r.coach_id = p_ws
$$;

-- As 20270415100000, except that a part is paid by what was typed against it and what Stripe took for it.
create or replace function public.money_owed_core(p_ws uuid, d date)
  returns table (k text, id uuid, lead uuid, client_ref text, name text, ref text, due date, amount numeric,
                 lft numeric, late numeric, currency text)
  language sql stable security definer set search_path = ''
as $$
  with cur as (
    select case when c.v ~ '^[A-Z]{3}$' then c.v else 'EUR' end as c
      from (select coalesce((select nullif(st.body ->> 'cur', '') from public.coach_sales_settings st
                               where st.ws = p_ws), 'EUR') as v) c
  ),
  raw as (
    select s.id as sale, s.lead_id, 'dep'::text as ref, (s.body #>> '{plan,dep,due}')::date as due,
           (s.body #>> '{plan,dep,amount}')::numeric as amount
      from public.coach_sales s
      where s.ws = p_ws and s.void_at is null and jsonb_typeof(s.body #> '{plan,dep}') = 'object'
    union all
    select s.id, s.lead_id, x ->> 'id', (x ->> 'due')::date, (x ->> 'amount')::numeric
      from public.coach_sales s,
           jsonb_array_elements(case when jsonb_typeof(s.body #> '{plan,inst}') = 'array'
                                     then s.body #> '{plan,inst}' else '[]'::jsonb end) x
      where s.ws = p_ws and s.void_at is null
  ),
  parts as (
    select r.*, coalesce((select sum(p.amount) from public.coach_sale_payments p
                            where p.sale_id = r.sale and p.ref = r.ref), 0)
              + coalesce((select sum(rc.amount) / 100.0 from public.pay_receipts rc
                            join public.pay_requests q on q.id = rc.request_id
                            where rc.coach_id = p_ws and q.sale_id = r.sale and q.part_ref = r.ref), 0) as paid
      from raw r where r.due is not null and r.amount > 0
  ),
  planend as (select p.sale, max(p.due) as last from parts p group by p.sale),
  led as (select * from public.money_ledger_core(p_ws)),
  dues as (
    select t.id, dd.due, row_number() over (partition by t.id order by dd.due) as i
      from public.client_terms t
      left join planend pe on pe.sale = t.sale_id
      cross join lateral public.money_due_dates(t, d) dd(due)
      where t.coach_id = p_ws and coalesce(t.fee, 0) > 0 and (pe.last is null or dd.due > pe.last)
  ),
  tsum as (
    select t.id, t.client_ref, t.name, t.currency, t.fee,
           count(u.due) * t.fee as due_sum,
           count(u.due) filter (where u.due < d - 3) * t.fee as late_sum,
           coalesce((select sum(l.amount) from led l where l.term_id = t.id and l.kind = 'fee'
                       and l.currency = t.currency), 0) as paid
      from public.client_terms t join dues u on u.id = t.id
      where t.coach_id = p_ws
      group by t.id
  )
  select 'part'::text, p.sale, p.lead_id,
         coalesce(l.link_id::text, (select t.client_ref from public.client_terms t
                                      where t.sale_id = p.sale and t.coach_id = p_ws order by t.starts_on limit 1)),
         btrim(l.first || ' ' || l.last), p.ref, p.due, p.amount, p.amount - p.paid,
         case when p.due < d - 3 then p.amount - p.paid else 0 end, (select c from cur)
    from parts p join public.coach_leads l on l.id = p.lead_id
    where p.paid < p.amount and l.merged_into is null
  union all
  select 'fee'::text, s.id, null::uuid, s.client_ref, s.name, null::text,
         (select u.due from dues u where u.id = s.id
            and u.i = least(floor(greatest(s.paid, 0) / s.fee)::int + 1, (select count(*) from dues v where v.id = s.id)::int)),
         s.fee, s.due_sum - s.paid, greatest(s.late_sum - s.paid, 0), s.currency
    from tsum s where s.due_sum > s.paid
$$;

-- ---------- $2: a won sale starts the client's term ----------
-- When someone accepts an invitation that a lead of the coach's was given (sales_on_link has just joined the lead
-- to the link), and the coach set no term for them, their term starts today from the sale: the offer's fee and
-- how often where the coach gave them, else a sale paid in one go with a length is that amount paid in full,
-- else nothing (nothing is worked out from instalments). It mirrors saleTerm in terms.js. The trigger is named to
-- run after sales_on_link. It never stops someone accepting.
create function public.terms_from_sale_on_link() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  s public.coach_sales;
  o jsonb;
  v_fee numeric;
  v_every text;
  v_months integer;
  v_parts integer;
  v_cur text;
  v_today date := (now() at time zone 'Europe/Dublin')::date;
begin
  if not (new.status = 'active' and old.status = 'invited') or new.client_id = new.coach_id then return new; end if;
  select * into l from public.coach_leads x where x.ws = new.coach_id and x.link_id = new.id and x.merged_into is null
    order by x.stage_at desc nulls last limit 1;
  if l.id is null then return new; end if;
  select * into s from public.coach_sales x where x.lead_id = l.id and x.ws = new.coach_id and x.void_at is null
    order by x.won_at desc nulls last limit 1;
  if s.id is null then return new; end if;
  if exists (select 1 from public.client_terms t where t.coach_id = new.coach_id and t.client_ref = new.id::text
               and t.ended_on is null) then return new; end if;
  select x into o from public.coach_sales_settings st,
       jsonb_array_elements(case when jsonb_typeof(st.body -> 'offers') = 'array' then st.body -> 'offers' else '[]'::jsonb end) x
    where st.ws = new.coach_id and lower(btrim(x ->> 'n')) = lower(btrim(coalesce(s.offer, '')))
    limit 1;
  v_cur := coalesce((select case when st.body ->> 'cur' ~ '^[A-Z]{3}$' then st.body ->> 'cur' end
                       from public.coach_sales_settings st where st.ws = new.coach_id), 'EUR');
  v_months := case when (o ->> 'months') ~ '^\d+$' then (o ->> 'months')::integer end;
  if v_months not in (3, 6, 12) then v_months := null; end if;
  v_fee := case when (o ->> 'fee') ~ '^\d+(\.\d+)?$' then (o ->> 'fee')::numeric end;
  v_every := case when o ->> 'every' in ('week', '4wk', 'month', '3mo', '6mo', '12mo', 'full') then o ->> 'every' else 'month' end;
  if coalesce(v_fee, 0) > 0 then
    if v_months is null and v_every = 'full' then v_every := 'month'; end if;
  else
    v_parts := (case when jsonb_typeof(s.body #> '{plan,dep}') = 'object' then 1 else 0 end)
             + coalesce(case when jsonb_typeof(s.body #> '{plan,inst}') = 'array'
                             then jsonb_array_length(s.body #> '{plan,inst}') end,
                        case when (o ->> 'inst') ~ '^\d+$' then (o ->> 'inst')::integer end, 1);
    v_fee := coalesce(s.value, case when (o ->> 'value') ~ '^\d+(\.\d+)?$' then (o ->> 'value')::numeric end);
    if not (coalesce(v_fee, 0) > 0 and v_months is not null and v_parts <= 1) then return new; end if;
    v_every := 'full';
  end if;
  insert into public.client_terms (coach_id, client_ref, link_id, name, starts_on, kind, len, ends_on, fee,
      currency, every, sale_id, note)
    values (new.coach_id, new.id::text, new.id, left(btrim(l.first || ' ' || l.last), 40), v_today,
      case when v_months is null then 'rolling' else 'months' end, v_months,
      case when v_months is null then null else public.money_term_end(v_today, 'months', v_months) end,
      v_fee, v_cur, v_every, s.id, 'Started from the sale when they accepted. Check it.');
  return new;
exception when others then
  raise warning 'terms_from_sale_on_link: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.terms_from_sale_on_link() from public, anon, authenticated;
create trigger terms_from_sale_on_link after update of status on public.coach_links
  for each row execute function public.terms_from_sale_on_link();

-- ---------- A7: what an admin is told, now with who may take card payments ----------
create or replace function public.money_admin_state() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not exists (select 1 from public.ember_admins a where a.user_id = me) then
    raise exception 'not_allowed';
  end if;
  return jsonb_build_object(
    'plan_sales', coalesce((select s.value #>> '{}' from public.ember_settings s where s.key = 'plan_sales'), 'testers'),
    'coach_limits', coalesce((select s.value = 'true'::jsonb from public.ember_settings s where s.key = 'coach_limits'), false),
    'testers', (select count(*) from public.ember_plan_testers),
    'client_pay', coalesce((select s.value #>> '{}' from public.ember_settings s where s.key = 'client_pay'), 'off'),
    'pay_testers', (select count(*) from public.ember_pay_testers),
    'accounts', (select count(*) from public.pay_accounts),
    'accounts_ready', (select count(*) from public.pay_accounts a where a.ready),
    'plans', (select count(*) from public.ember_plans),
    'paid_plans', (select count(*) from public.entitlements e where e.source = 'stripe'),
    'gift_plans', (select count(*) from public.entitlements e where e.source = 'gift'),
    'requests', (select count(*) from public.pay_requests),
    'requests_live', (select count(*) from public.pay_requests q where q.status in ('paid', 'active', 'late', 'cancelling')),
    'receipts', (select count(*) from public.pay_receipts),
    'typed_coaches', (select count(distinct t.coach_id) from public.client_terms t),
    'typed_terms', (select count(*) from public.client_terms t where t.ended_on is null),
    'typed_pays', (select count(*) from public.coach_sale_payments));
end;
$$;
