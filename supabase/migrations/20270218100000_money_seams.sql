-- Money, wave A of "Money: the research and the improved feature set" (16 December 2026): the three seams
-- between Sales, a client's term and Stripe, the outcomes of a renewal, and the alerts.
--
--   A1  a term can name the sale it came from (client_terms.sale_id), so a won sale starts the client's fee
--   A2  one schedule of what is owed: the parts of a won sale's payment plan and the periods of a client's fee,
--       each counted once (money_owed_core, money_owed, and outstanding and missed in money_fig_core)
--   A3  one ledger: what was typed in and what Stripe took, each row with its client, its term and its sale
--       (money_ledger_core, money_ledger); a payment request can name the term or the sale it pays
--   A5  what happened as a term came to its end (client_term_outcome), why a client left (client_term_left),
--       and the figure renewal_rate
--   A6  the push kind `money` and its daily look (money_tick): a first name and the kind of thing, never an amount
--   A7  what an Ember admin is told about what is live (money_admin_state); it switches nothing
--
-- The rules that hold: nobody reads these tables through the API; money_figures is the only way a figure leaves;
-- a figure with nothing behind it is absent, never nought; every amount is the coach's own typing unless a row
-- says it came from Stripe; nothing here is sent to a client.
--
-- coach_sale_payments.src 'stripe' stays unused on purpose: what Stripe took is read from pay_receipts, which
-- only Stripe's signed notice writes, so no second copy of a card payment can be typed in or fall out of step.
comment on column public.coach_sale_payments.src is
  'Always typed. A payment taken through Stripe is a row of pay_receipts and is read with these through money_ledger_core; nothing writes stripe here.';

alter table public.client_terms
  add column sale_id uuid references public.coach_sales on delete set null;
create index client_terms_sale on public.client_terms (sale_id) where sale_id is not null;

alter table public.pay_requests
  add column term_id uuid references public.client_terms on delete set null,
  add column sale_id uuid references public.coach_sales on delete set null;

-- ---------- A3: a request for payment names the client's open term ----------
-- The pay function makes the request; this fills in the term it is for when the client has one in that currency,
-- so what Stripe then takes comes off what that term is owed.
create function public.money_request_term() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.term_id is null and new.link_id is not null then
    select t.id into new.term_id from public.client_terms t
      where t.coach_id = new.coach_id and t.client_ref = new.link_id::text and t.ended_on is null
        and t.currency = upper(new.currency)
      limit 1;
  end if;
  return new;
exception when others then
  return new; -- a request is never stopped by this
end;
$$;
create trigger pay_requests_term before insert on public.pay_requests
  for each row execute function public.money_request_term();
revoke all on function public.money_request_term() from public, anon, authenticated;

-- The term a client's payment on a day belongs to: the one running that day, in that currency.
create function public.money_term_at(p_ws uuid, p_ref text, p_cur text, p_day date) returns uuid
  language sql stable security definer set search_path = ''
as $$
  select t.id from public.client_terms t
    where t.coach_id = p_ws and t.client_ref = p_ref and t.currency = p_cur and t.starts_on <= p_day
      and (t.ended_on is null or t.ended_on > p_day)
    order by t.starts_on desc limit 1
$$;
revoke all on function public.money_term_at(uuid, text, text, date) from public, anon, authenticated;

-- ---------- A3: one ledger ----------
-- Every payment of one coach's: typed in (a sale's, a fee, a pack, anything else) and taken through Stripe.
-- A sale's payment names its client once the lead is one (the lead's link, else the term made from the sale).
create function public.money_ledger_core(p_ws uuid)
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
  select r.id, 'stripe'::text, 'fee'::text, (r.at at time zone 'Europe/Dublin')::date, r.amount / 100.0,
         upper(r.currency), q.link_id::text,
         coalesce(q.term_id, public.money_term_at(p_ws, q.link_id::text, upper(r.currency),
           (r.at at time zone 'Europe/Dublin')::date)),
         q.sale_id, null::uuid, q.name, 'stripe'::text, null::text, null::text, r.at
    from public.pay_receipts r left join public.pay_requests q on q.id = r.request_id
    where r.coach_id = p_ws
$$;
revoke all on function public.money_ledger_core(uuid) from public, anon, authenticated;

-- The caller's ledger between two dates, newest first. This is what the Money page lists and exports.
create function public.money_ledger(p_from date, p_to date)
  returns table (id text, src text, kind text, paid_on date, amount numeric, currency text, client_ref text,
                 term_id uuid, sale_id uuid, lead_id uuid, who text, how text, ref text, note text, at timestamptz)
  language sql stable security definer set search_path = ''
as $$
  select * from public.money_ledger_core((select auth.uid())) x
    where x.paid_on between p_from and p_to
    order by x.paid_on desc, x.at desc
    limit 3000
$$;
revoke all on function public.money_ledger(date, date) from public, anon;
grant execute on function public.money_ledger(date, date) to authenticated;

-- ---------- A2: one schedule of what is owed ----------
-- One row for each part of a won sale's payment plan not yet covered by the payments that name it (k 'part'),
-- and one for each term with fee periods fallen due and not paid (k 'fee'). A term made from a sale with a plan
-- takes its own periods only after the plan's last part, so the same money is never owed twice. `late` is the
-- part of `lft` more than three days past its day. Parts still to come are listed too (due after d).
create function public.money_owed_core(p_ws uuid, d date)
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
                            where p.sale_id = r.sale and p.ref = r.ref), 0) as paid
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
revoke all on function public.money_owed_core(uuid, date) from public, anon, authenticated;

-- The caller's one list of what is owed, oldest first: [{ k, id, lead, client_ref, name, ref, due, amount, left,
-- late, currency }]. Sales' own "Owed to you" card for the owner, the Money page and a client's Billing read it.
create function public.money_owed() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', o.k, 'id', o.id, 'lead', o.lead, 'client_ref', o.client_ref,
           'name', o.name, 'ref', o.ref, 'due', o.due, 'amount', o.amount, 'left', o.lft, 'late', o.late,
           'currency', o.currency) order by o.due, o.name), '[]'::jsonb)
    from public.money_owed_core((select auth.uid()), (now() at time zone 'Europe/Dublin')::date) o
    where (select auth.uid()) is not null
$$;
revoke all on function public.money_owed() from public, anon;
grant execute on function public.money_owed() to authenticated;

-- ---------- A1: a term that names its sale ----------
-- As before (20270109100000), and p may carry sale_id: a won sale of the caller's own workspace. One that is not
-- is left out without a word, so a term is never refused over it. A new fee keeps the sale of the term it follows.
create or replace function public.client_term_put(p jsonb) returns public.client_terms
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  old public.client_terms;
  r public.client_terms;
  v_ref text := nullif(trim(coalesce(p ->> 'client_ref', '')), '');
  v_link uuid := nullif(p ->> 'link_id', '')::uuid;
  v_kind text := coalesce(p ->> 'kind', 'rolling');
  v_len integer := nullif(p ->> 'len', '')::integer;
  v_start date := coalesce(nullif(p ->> 'starts_on', '')::date, current_date);
  v_end date := nullif(p ->> 'ends_on', '')::date;
  v_fee numeric := nullif(p ->> 'fee', '')::numeric;
  v_cur text := upper(coalesce(nullif(p ->> 'currency', ''), 'EUR'));
  v_every text := coalesce(nullif(p ->> 'every', ''), 'month');
  v_today date := (now() at time zone 'Europe/Dublin')::date;
  v_sale uuid;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if coalesce(p ->> 'sale_id', '') ~ '^[0-9a-fA-F-]{36}$' then
    select s.id into v_sale from public.coach_sales s
      where s.id = (p ->> 'sale_id')::uuid and s.ws = me and s.void_at is null;
  end if;
  if nullif(p ->> 'id', '') is not null then
    select * into old from public.client_terms t where t.id = (p ->> 'id')::uuid and t.coach_id = me;
    if old.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
    if old.ended_on is not null then raise exception 'closed' using errcode = '22023'; end if;
    v_ref := old.client_ref;
    v_link := old.link_id;
  end if;
  if v_ref is null and v_link is null then raise exception 'client_ref' using errcode = '22023'; end if;
  -- a client with an account: the link must be the caller's own, and not the caller coaching themselves
  if v_link is not null then
    perform 1 from public.coach_links l
      where l.id = v_link and l.coach_id = me and l.client_id is distinct from me;
    if not found then raise exception 'not your client' using errcode = '42501'; end if;
    v_ref := v_link::text;
  elsif v_ref !~ '^h:' then
    raise exception 'client_ref' using errcode = '22023';
  end if;
  -- the end of a fixed term comes from its length unless a date was typed
  if v_kind = 'rolling' then
    v_len := null; v_end := null;
  elsif v_end is null then
    if v_len is null then raise exception 'len' using errcode = '22023'; end if;
    v_end := public.money_term_end(v_start, v_kind, v_len);
  end if;

  if old.id is not null
     and old.starts_on < v_today
     and (old.fee is distinct from v_fee or old.currency <> v_cur or old.every <> v_every) then
    -- a new fee from today; the old one keeps its dates. A fixed term whose end has passed cannot take one.
    if v_kind <> 'rolling' and v_end <= v_today then raise exception 'ended' using errcode = '22023'; end if;
    update public.client_terms t set ended_on = v_today, closed = 'changed', updated_at = now() where t.id = old.id;
    insert into public.client_terms (coach_id, client_ref, link_id, name, starts_on, kind, len, ends_on, fee,
        currency, every, note, outcome, outcome_on, follow_on, sale_id)
      values (me, v_ref, v_link, left(coalesce(p ->> 'name', old.name), 40), v_today, v_kind, v_len,
        v_end, v_fee, v_cur, v_every,
        nullif(left(coalesce(p ->> 'note', old.note, ''), 500), ''),
        case when old.outcome = 'talk' then old.outcome end,
        case when old.outcome = 'talk' then old.outcome_on end,
        case when old.outcome = 'talk' then old.follow_on end, coalesce(v_sale, old.sale_id))
      returning * into r;
    update public.client_terms t set next_id = r.id where t.id = old.id;
    return r;
  end if;

  if old.id is not null then
    update public.client_terms t set
        name = left(coalesce(p ->> 'name', t.name), 40),
        starts_on = v_start, kind = v_kind, len = v_len, ends_on = v_end, fee = v_fee, currency = v_cur,
        every = v_every, note = nullif(left(coalesce(p ->> 'note', ''), 500), ''),
        sale_id = coalesce(v_sale, t.sale_id), updated_at = now()
      where t.id = old.id
      returning * into r;
    return r;
  end if;

  insert into public.client_terms (coach_id, client_ref, link_id, name, starts_on, kind, len, ends_on, fee,
      currency, every, note, sale_id)
    values (me, v_ref, v_link, left(coalesce(p ->> 'name', ''), 40), v_start, v_kind, v_len, v_end, v_fee, v_cur,
      v_every, nullif(left(coalesce(p ->> 'note', ''), 500), ''), v_sale)
    returning * into r;
  return r;
exception
  when unique_violation then raise exception 'open' using errcode = '23505';
end;
$$;

-- ---------- A5: what happened as a term came to its end ----------
-- p: { outcome ('renewed' | 'extended' | 'not' | 'talk'), and for renewed or extended: kind, len, ends_on, fee,
-- every, currency (each as the old term's unless given); for talk: follow_on; for not: why, note }.
-- Renewed and extended close the term on its own last day and open the next from that day, so recurring income
-- never has a gap or a day counted twice; the difference is the coach's own word for it. Not renewing keeps the
-- term running to its end and takes it out of the renewals still to settle. Only a fixed term has an end.
create function public.client_term_outcome(p_id uuid, p jsonb) returns public.client_terms
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.client_terms;
  r public.client_terms;
  v_out text := coalesce(p ->> 'outcome', '');
  v_today date := (now() at time zone 'Europe/Dublin')::date;
  v_kind text; v_len integer; v_end date; v_fee numeric; v_every text; v_cur text;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into t from public.client_terms x where x.id = p_id and x.coach_id = me for update;
  if t.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if t.ended_on is not null then raise exception 'closed' using errcode = '22023'; end if;
  if t.kind = 'rolling' then raise exception 'rolling' using errcode = '22023'; end if;
  if v_out not in ('renewed', 'extended', 'not', 'talk') then raise exception 'outcome' using errcode = '22023'; end if;

  if v_out = 'talk' then
    update public.client_terms x set outcome = 'talk', outcome_on = v_today,
        follow_on = case when coalesce(p ->> 'follow_on', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'follow_on')::date end,
        updated_at = now()
      where x.id = t.id returning * into r;
    return r;
  end if;
  if v_out = 'not' then
    update public.client_terms x set outcome = 'not', outcome_on = v_today, follow_on = null,
        left_why = case when p ->> 'why' in ('goal', 'price', 'time', 'results', 'coach', 'personal', 'unsaid', 'other')
                        then p ->> 'why' end,
        left_note = nullif(left(btrim(coalesce(p ->> 'note', '')), 300), ''), updated_at = now()
      where x.id = t.id returning * into r;
    return r;
  end if;

  v_kind := coalesce(nullif(p ->> 'kind', ''), t.kind);
  if v_kind not in ('weeks', 'months', 'rolling') then raise exception 'kind' using errcode = '22023'; end if;
  v_len := coalesce(nullif(p ->> 'len', '')::integer, t.len);
  v_end := case when v_kind = 'rolling' then null
                else coalesce(nullif(p ->> 'ends_on', '')::date, public.money_term_end(t.ends_on, v_kind, v_len)) end;
  if v_kind = 'rolling' then v_len := null;
  elsif v_end is null or v_end <= t.ends_on then raise exception 'ends_on' using errcode = '22023'; end if;
  v_fee := case when p ? 'fee' then nullif(p ->> 'fee', '')::numeric else t.fee end;
  v_every := coalesce(nullif(p ->> 'every', ''), t.every);
  if v_kind = 'rolling' and v_every = 'full' then v_every := 'month'; end if;
  v_cur := upper(coalesce(nullif(p ->> 'currency', ''), t.currency));

  update public.client_terms x set ended_on = t.ends_on, closed = 'renewed', outcome = v_out, outcome_on = v_today,
      follow_on = null, updated_at = now()
    where x.id = t.id;
  insert into public.client_terms (coach_id, client_ref, link_id, name, starts_on, kind, len, ends_on, fee,
      currency, every, note)
    values (me, t.client_ref, t.link_id, t.name, t.ends_on, v_kind, v_len, v_end, v_fee, v_cur, v_every, t.note)
    returning * into r;
  update public.client_terms x set next_id = r.id where x.id = t.id;
  return r;
end;
$$;

-- Takes back an outcome recorded by mistake: a talk or a "not renewing" is cleared; a renewal or an extension
-- whose next term nothing has been paid towards is undone (the next term goes and this one is open again).
create function public.client_term_outcome_undo(p_id uuid) returns public.client_terms
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.client_terms;
  r public.client_terms;
begin
  select * into t from public.client_terms x where x.id = p_id and x.coach_id = me for update;
  if t.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if t.closed = 'renewed' and t.next_id is not null then
    if exists (select 1 from public.coach_sale_payments y where y.term_id = t.next_id)
       or exists (select 1 from public.client_terms n where n.id = t.next_id and n.ended_on is not null) then
      raise exception 'paid' using errcode = '22023';
    end if;
    delete from public.client_terms n where n.id = t.next_id and n.coach_id = me;
    update public.client_terms x set ended_on = null, closed = null, outcome = null, outcome_on = null,
        next_id = null, updated_at = now()
      where x.id = t.id returning * into r;
    return r;
  end if;
  if t.ended_on is not null then raise exception 'closed' using errcode = '22023'; end if;
  update public.client_terms x set outcome = null, outcome_on = null, follow_on = null, left_why = null,
      left_note = null, updated_at = now()
    where x.id = t.id returning * into r;
  return r;
end;
$$;

-- Why a client left, asked once as the coaching ends: kept on their open term (which the ending then closes) or
-- on the term their leaving closed. Nothing is kept for a client who never had a term.
create function public.client_term_left(p_ref text, p_why text, p_note text default null) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v_id uuid;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_why is not null and p_why not in ('goal', 'price', 'time', 'results', 'coach', 'personal', 'unsaid', 'other') then
    raise exception 'why' using errcode = '22023';
  end if;
  select t.id into v_id from public.client_terms t
    where t.coach_id = me and t.client_ref = p_ref and (t.ended_on is null or t.closed in ('left', 'renewed'))
    order by (t.ended_on is null) desc, t.ended_on desc nulls last, t.starts_on desc limit 1;
  if v_id is null then return false; end if;
  update public.client_terms t set left_why = p_why, left_note = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
      updated_at = now()
    where t.id = v_id;
  return true;
end;
$$;

-- When the coaching ends, the term ends with it. As before, and now a term already renewed for a later day ends
-- today too, and the term that was to follow it, not yet started, goes.
create or replace function public.client_terms_on_end() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
begin
  delete from public.client_terms n
    where n.link_id = old.id and n.ended_on is null and n.starts_on > d
      and exists (select 1 from public.client_terms o where o.next_id = n.id)
      and not exists (select 1 from public.coach_sale_payments y where y.term_id = n.id);
  update public.client_terms t
    set ended_on = greatest(d, t.starts_on), closed = 'left', updated_at = now()
    where t.link_id = old.id and (t.ended_on is null or (t.closed = 'renewed' and t.ended_on > d));
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- ---------- a fee logged on a client whose term came from a sale ----------
-- As before (20270109100000). One thing is new: a fee logged against a term that came from a sale goes first
-- towards that sale's payment plan, oldest part first, as the Sales area itself would log it, so the plan in
-- Sales and what is owed in Money always agree; anything over the plan is a fee on the term as usual.
create or replace function public.money_pay_put(p jsonb) returns public.coach_sale_payments
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r public.coach_sale_payments;
  v_kind text := coalesce(nullif(p ->> 'kind', ''), 'fee');
  v_term uuid := nullif(p ->> 'term_id', '')::uuid;
  v_ref text := nullif(trim(coalesce(p ->> 'client_ref', '')), '');
  v_cur text := upper(coalesce(nullif(p ->> 'currency', ''), 'EUR'));
  t public.client_terms;
  v_on date := coalesce(nullif(p ->> 'paid_on', '')::date, (now() at time zone 'Europe/Dublin')::date);
  v_left numeric := (p ->> 'amount')::numeric;
  v_take numeric;
  v_last text;
  part record;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if v_kind not in ('fee', 'pack', 'other') then raise exception 'kind' using errcode = '22023'; end if;
  if v_term is not null then
    select * into t from public.client_terms x where x.id = v_term and x.coach_id = me;
    if t.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
    v_ref := t.client_ref;
    if p ->> 'currency' is null then v_cur := t.currency; end if;
  end if;
  if v_ref is not null and v_ref !~ '^h:' then
    -- a client with an account must be the caller's own
    perform 1 from public.coach_links l where l.id::text = v_ref and l.coach_id = me;
    if not found then
      perform 1 from public.client_terms x where x.client_ref = v_ref and x.coach_id = me;
      if not found then raise exception 'not your client' using errcode = '42501'; end if;
    end if;
  end if;
  if nullif(p ->> 'id', '') is not null then
    update public.coach_sale_payments x set
        kind = v_kind, client_ref = v_ref, term_id = v_term,
        paid_on = coalesce(nullif(p ->> 'paid_on', '')::date, x.paid_on),
        amount = (p ->> 'amount')::numeric, currency = v_cur,
        how = left(coalesce(p ->> 'how', ''), 16),
        ref = nullif(left(coalesce(p ->> 'ref', ''), 80), ''),
        note = nullif(left(coalesce(p ->> 'note', ''), 300), ''),
        by = me
      where x.id = (p ->> 'id')::uuid and x.ws = me and x.sale_id is null and x.src = 'typed'
      returning * into r;
    if r.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
    return r;
  end if;
  -- towards the sale's plan first
  if v_kind = 'fee' and t.sale_id is not null and v_left > 0 then
    for part in
      select o.ref, o.lft from public.money_owed_core(me, v_on + 3660) o
        where o.k = 'part' and o.id = t.sale_id and o.currency = v_cur
        order by o.due, o.ref
    loop
      exit when v_left <= 0;
      v_take := least(v_left, part.lft);
      perform public.sales_pay_put(t.sale_id, jsonb_build_object('on', v_on, 'amount', v_take,
        'how', coalesce(p ->> 'how', ''), 'note', coalesce(p ->> 'note', ''), 'ref', part.ref));
      v_left := v_left - v_take;
      v_last := part.ref;
    end loop;
    if v_left <= 0 then
      select * into r from public.coach_sale_payments x
        where x.sale_id = t.sale_id and x.ref = v_last and x.paid_on = v_on
        order by x.created_at desc, x.id desc limit 1;
      return r;
    end if;
  end if;
  insert into public.coach_sale_payments (ws, kind, client_ref, term_id, paid_on, amount, currency, how, ref, note,
      src, by)
    values (me, v_kind, v_ref, v_term, v_on, v_left, v_cur, left(coalesce(p ->> 'how', ''), 16),
      nullif(left(coalesce(p ->> 'ref', ''), 80), ''), nullif(left(coalesce(p ->> 'note', ''), 300), ''),
      'typed', me)
    returning * into r;
  return r;
end;
$$;

-- Removing a payment: one of a sale's goes the way Sales removes it, so the sale's own page follows.
create or replace function public.money_pay_drop(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if exists (select 1 from public.coach_sale_payments x
               where x.id = p_id and x.ws = me and x.kind = 'sale' and x.src = 'typed') then
    perform public.sales_pay_drop(p_id);
    return;
  end if;
  delete from public.coach_sale_payments x
    where x.id = p_id and x.ws = me and x.sale_id is null and x.src = 'typed';
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end;
$$;

-- ---------- the figures, on the one ledger and the one schedule ----------
-- As 20270109100000, with three changes: a payment Stripe took is matched to the client's term, so it comes off
-- what that term is owed; outstanding and missed are counted from money_owed_core, so a won sale's payment plan
-- is in them once and a term made from that sale does not count the same money again; and a new key:
--   renewal_rate   of the fixed terms whose last day fell in the period and were settled (renewed, extended, not
--                  renewing, or the client left within 30 days of the end with nothing recorded), the share that
--                  renewed or extended, 0 to 1 (currency ''); absent with fewer than five settled
create or replace function public.money_fig_core(p_ws uuid, p_from date, p_to date)
  returns table (key text, currency text, value numeric, n integer, left_out text)
  language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  d date := least(p_to, (now() at time zone 'Europe/Dublin')::date);
begin
  return query
  with pays as (
    select x.paid_on, x.amount, x.currency, x.client_ref, x.term_id, x.kind
      from public.money_ledger_core(p_ws) x
  ),
  owed as (
    select o.k, o.currency, o.lft, o.late from public.money_owed_core(p_ws, d) o where o.due <= d
  ),
  -- clients who left, by the term that closed so
  gone as (
    select distinct on (t.client_ref) t.client_ref, t.ended_on, t.fee
      from public.client_terms t where t.coach_id = p_ws and t.closed = 'left' and t.ended_on <= d
      order by t.client_ref, t.ended_on desc
  ),
  -- fixed terms whose last day fell in the period, and how each was settled
  settled as (
    select case when t.outcome in ('renewed', 'extended') then 1 else 0 end as kept
      from public.client_terms t
      where t.coach_id = p_ws and t.kind <> 'rolling' and t.ends_on between p_from and p_to
        and coalesce(t.closed, '') <> 'changed'
        and (t.outcome in ('renewed', 'extended', 'not')
             or (t.closed = 'left' and t.ended_on >= t.ends_on - 30))
  )
  select 'cash_collected', p.currency, sum(p.amount), count(*)::integer, null::text
    from pays p where p.paid_on between p_from and p_to group by p.currency
  union all
  select 'mrr', t.currency, round(sum(public.money_month_worth(t)), 2), count(distinct t.client_ref)::integer, null
    from public.client_terms t where t.coach_id = p_ws and public.money_active(t, d) group by t.currency
  union all
  select 'clients_paying', '', count(distinct t.client_ref), count(distinct t.client_ref)::integer, null
    from public.client_terms t where t.coach_id = p_ws and public.money_active(t, d)
    having count(*) > 0
  union all
  select 'mrr_new', t.currency, round(sum(public.money_month_worth(t)), 2), count(*)::integer, null
    from public.client_terms t where t.coach_id = p_ws and coalesce(t.fee, 0) > 0 and t.starts_on between p_from and p_to
      and not exists (select 1 from public.client_terms o where o.next_id = t.id)
    group by t.currency
  union all
  select 'mrr_changed', t.currency, round(sum(public.money_month_worth(t) - public.money_month_worth(o)), 2),
      count(*)::integer, null
    from public.client_terms t join public.client_terms o on o.next_id = t.id and o.closed in ('changed', 'renewed') and o.currency = t.currency
    where t.coach_id = p_ws and t.starts_on between p_from and p_to
      and public.money_month_worth(t) <> public.money_month_worth(o)
    group by t.currency
  union all
  select 'mrr_lost', t.currency, round(sum(public.money_month_worth(t)), 2), count(*)::integer, null
    from public.client_terms t where t.coach_id = p_ws and t.closed = 'left' and coalesce(t.fee, 0) > 0 and t.ended_on between p_from and p_to
      and (t.every <> 'full' or t.ends_on > t.ended_on)
    group by t.currency
  union all
  select 'renewals_due_30', '', count(*), count(*)::integer, null
    from public.client_terms t where t.coach_id = p_ws and t.ended_on is null and t.kind <> 'rolling' and coalesce(t.outcome, 'talk') = 'talk'
      and t.ends_on between d and d + 30
    having count(*) > 0
  union all
  select 'renewals_at_stake', t.currency, round(sum(public.money_month_worth(t)), 2), count(*)::integer, null
    from public.client_terms t where t.coach_id = p_ws and t.ended_on is null and t.kind <> 'rolling' and coalesce(t.outcome, 'talk') = 'talk'
      and t.ends_on between d and d + 30 and coalesce(t.fee, 0) > 0
    group by t.currency
  union all
  select 'renewals_overdue', '', count(*), count(*)::integer, null
    from public.client_terms t where t.coach_id = p_ws and t.ended_on is null and t.kind <> 'rolling' and coalesce(t.outcome, 'talk') = 'talk'
      and t.ends_on < d
    having count(*) > 0
  union all
  select 'renewal_rate', '', round(sum(s.kept)::numeric / count(*), 4), count(*)::integer, null
    from settled s having count(*) >= 5
  union all
  select 'outstanding', u.currency, sum(u.lft), count(*)::integer, null
    from owed u group by u.currency having sum(u.lft) > 0
  union all
  select 'missed', u.currency, sum(u.late), (count(*) filter (where u.late > 0))::integer, null
    from owed u group by u.currency having sum(u.late) > 0
  union all
  select 'paying_left', '', count(*), count(*)::integer, null
    from gone g where g.ended_on between p_from and p_to and coalesce(g.fee, 0) > 0
    having count(*) > 0
  union all
  select 'paying_churn', '', round(x.gone::numeric / x.base, 4), x.base::integer, null
    from (select (select count(*) from gone g where g.ended_on between p_from and p_to and coalesce(g.fee, 0) > 0) as gone,
                 (select count(distinct y.client_ref) from public.client_terms y
                    -- paying as the first day began: a fee that closed that day still counts
                    where y.coach_id = p_ws and coalesce(y.fee, 0) > 0 and y.starts_on <= p_from
                      and (y.ended_on is null or y.ended_on >= p_from) and (y.every <> 'full' or y.ends_on > p_from)) as base) x
    where x.base > 0
  union all
  select 'avg_client_value', p.currency, round(sum(p.amount) / count(distinct g.client_ref), 2),
      count(distinct g.client_ref)::integer,
      case when count(distinct g.client_ref) < 5 then 'estimate' end
    from gone g join pays p on p.client_ref = g.client_ref
    group by p.currency;
end;
$$;

-- ---------- A6: the alerts ----------
insert into public.push_kind_list (k, who) values ('money', 'coach') on conflict do nothing;

-- Once a day: a fee that looks missed, a term ending within 30 days and within 14 with nothing recorded, and a
-- term whose end has passed with nothing recorded. Each is told once (the key carries the term and its day),
-- to the coach only, as a first name and the kind of thing: never an amount.
create function public.money_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  c record; t record; o record;
  n integer := 0;
begin
  for c in select distinct x.coach_id from public.client_terms x where x.ended_on is null or x.ended_on > d - 30 loop
    begin
      for t in
        select x.id, x.name, x.ends_on from public.client_terms x
          where x.coach_id = c.coach_id and x.ended_on is null and x.kind <> 'rolling'
            and coalesce(x.outcome, 'talk') = 'talk' and x.ends_on between d - 14 and d + 30
            and (x.follow_on is null or x.follow_on <= d)
      loop
        if public.push_add(c.coach_id, 'money',
             'mn:rn:' || t.id || ':' || t.ends_on || ':' ||
               case when t.ends_on < d then 'over' when t.ends_on <= d + 14 then '14' else '30' end,
             public.push_first(t.name, 'A client'),
             case when t.ends_on < d then 'Their term has ended and nothing is recorded yet'
                  when t.ends_on <= d + 14 then 'Their term ends within two weeks'
                  else 'Their term ends within 30 days' end,
             'money:renew', 'mn:rn:' || t.id) then
          n := n + 1;
        end if;
      end loop;
      for o in select * from public.money_owed_core(c.coach_id, d) x where x.late > 0 and x.due >= d - 21 loop
        if public.push_add(c.coach_id, 'money', 'mn:miss:' || o.id || ':' || coalesce(o.ref, '') || ':' || o.due,
             public.push_first(o.name, 'A client'), 'A payment looks missed', 'money:owed', 'mn:miss:' || o.id) then
          n := n + 1;
        end if;
      end loop;
    exception when others then
      raise warning 'money_tick: %', sqlerrm; -- one coach's rows never stop the rest
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.money_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('ember-money', '20 8 * * *', 'select public.money_tick()');
  end if;
end;
$$;

-- ---------- A7: what is live, for an Ember admin ----------
-- Counts and switches only: no coach, no client, no amount. It switches nothing.
create function public.money_admin_state() returns jsonb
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

revoke all on function public.client_term_outcome(uuid, jsonb) from public, anon;
revoke all on function public.client_term_outcome_undo(uuid) from public, anon;
revoke all on function public.client_term_left(text, text, text) from public, anon;
revoke all on function public.money_admin_state() from public, anon;
grant execute on function public.client_term_outcome(uuid, jsonb) to authenticated;
grant execute on function public.client_term_outcome_undo(uuid) to authenticated;
grant execute on function public.client_term_left(text, text, text) to authenticated;
grant execute on function public.money_admin_state() to authenticated;
