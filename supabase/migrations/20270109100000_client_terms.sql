-- A client's term and fee, payments a coach logs by hand, and the one function every money figure is read through.
-- Build-plan threads 14 (Money) and 39 (terms and renewals), round 1; plan approved by the owner 15 Dec 2026:
-- https://claude.ai/artifact/Y7T4fR4eto2bEjiqYKtjYc
--
--   client_terms        a client's start, term, end and fee as the coach typed it, one row a fee period
--   coach_sale_payments created by the Sales migration (20270102100000); this file adds the term's key to it and
--                       the functions by which a coach logs a fee, a pack or another payment (never a sale)
--   money_figures       recurring income, clients paying, renewals due, cash collected, outstanding, missed, who
--                       left and what a client is worth. Coach Command's biz_kpis calls it; no screen counts rows.
--
-- The rules that must hold:
--  * A term and a fee are the coach's own record. Nobody else reads them: not the client, not a setter or closer,
--    not a team owner. Everything is read through security-definer functions that look only at the caller's rows.
--  * Every amount here was typed in by the coach and is marked so (src 'typed'); a figure from Stripe is a
--    pay_receipts row, written only by the server from Stripe's signed notice.
--  * Currencies are never added together: every figure is one row a currency.
--  * Sample clients never reach the server, so nothing sample is ever counted.
--  * The coach as their own client has no term (nobody pays themselves).
-- The same definitions are in web/src/app/terms.js, for the coach's sample clients and the screens; the two are
-- tested against the same cases (supabase/tests/client-terms.sql, web/test/terms.test.mjs).

-- ---------- a client's term ----------
create table public.client_terms (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null references auth.users on delete cascade,
  -- which client: a link's id for a client with an account, 'h:' and the coach's own id for one added by hand
  client_ref text not null check (char_length(client_ref) between 1 and 64),
  link_id    uuid references public.coach_links on delete set null,
  -- the name the coach knew them by, so a term outlives the link
  name       text not null default '' check (char_length(name) <= 40),
  starts_on  date not null,
  -- a fixed number of weeks or months, or rolling until stopped
  kind       text not null check (kind in ('weeks', 'months', 'rolling')),
  len        smallint check (len is null or len between 1 and 260),
  ends_on    date,
  -- the fee as typed; none means the client is in no recurring figure
  fee        numeric(10, 2) check (fee is null or fee between 0 and 9999999),
  currency   text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  every      text not null default 'month' check (every in ('week', '4wk', 'month', '3mo', '6mo', '12mo', 'full')),
  note       text check (note is null or char_length(note) <= 500),
  -- what the coach recorded as the end came near (the full set of outcomes arrives in round 2)
  outcome    text check (outcome in ('renewed', 'extended', 'not', 'talk')),
  outcome_on date,
  follow_on  date,
  -- closed: renewed (a new term follows), changed (a new fee follows), left (the coaching ended)
  ended_on   date,
  closed     text check (closed in ('renewed', 'changed', 'left')),
  left_why   text check (left_why in ('goal', 'price', 'time', 'results', 'coach', 'personal', 'unsaid', 'other')),
  left_note  text check (left_note is null or char_length(left_note) <= 300),
  next_id    uuid references public.client_terms on delete set null,
  src        text not null default 'typed' check (src = 'typed'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'rolling') = (ends_on is null)),
  check (ends_on is null or ends_on > starts_on),
  check (kind <> 'rolling' or every <> 'full'),
  check ((ended_on is null) = (closed is null)),
  check (ended_on is null or ended_on >= starts_on)
);
-- one open term a client
create unique index client_terms_open on public.client_terms (coach_id, client_ref) where ended_on is null;
create index client_terms_coach on public.client_terms (coach_id, starts_on);
create index client_terms_link on public.client_terms (link_id) where link_id is not null;
alter table public.client_terms enable row level security;
-- nobody reads or writes the table directly: everything goes through the functions below
revoke all on public.client_terms from anon, authenticated;

-- a payment can name the term it pays
alter table public.coach_sale_payments
  add constraint coach_sale_payments_term foreign key (term_id) references public.client_terms on delete set null;
create index coach_sale_payments_term on public.coach_sale_payments (term_id) where term_id is not null;
create index coach_sale_payments_client on public.coach_sale_payments (ws, client_ref) where client_ref is not null;

-- ---------- the rules, once ----------
-- A month's worth of a fee: weekly x 52 / 12, every 4 weeks x 13 / 12, quarterly / 3, half-yearly / 6, yearly / 12;
-- paid in full is the price over the months of the term.
create function public.money_month_worth(t public.client_terms) returns numeric
  language sql immutable set search_path = ''
as $$
  select case
    when t.fee is null or t.fee <= 0 then 0
    when t.every = 'week' then t.fee * 52 / 12
    when t.every = '4wk' then t.fee * 13 / 12
    when t.every = 'month' then t.fee
    when t.every = '3mo' then t.fee / 3
    when t.every = '6mo' then t.fee / 6
    when t.every = '12mo' then t.fee / 12
    -- paid in full: the price over the term's months (a month is 365 / 12 days)
    else t.fee / nullif((t.ends_on - t.starts_on) * 12.0 / 365, 0)
  end
$$;

-- Is a fee counted on day d? From its start until it closed. A fee paid in full counts while the term runs; a
-- recurring fee whose end has passed with nothing recorded still counts, because the client may still be paying:
-- it shows as a renewal overdue until the coach says what happened.
create function public.money_active(t public.client_terms, d date) returns boolean
  language sql immutable set search_path = ''
as $$
  select coalesce(t.fee, 0) > 0
    and t.starts_on <= d
    and (t.ended_on is null or t.ended_on > d)
    and (t.every <> 'full' or t.ends_on > d)
$$;

-- The days a fee falls due up to d: every period from the start, while the term is open; paid in full once.
create function public.money_due_dates(t public.client_terms, d date) returns setof date
  language sql immutable set search_path = ''
as $$
  with lim as (
    select least(d, coalesce(t.ended_on - 1, d)) as upto
  )
  select x::date from lim, lateral (
    select t.starts_on as x where t.every = 'full' and t.starts_on <= lim.upto
    union all
    select (t.starts_on + (k * case t.every when 'week' then 7 else 28 end))
      from generate_series(0, 5000) k
      where t.every in ('week', '4wk')
        and t.starts_on + (k * case t.every when 'week' then 7 else 28 end) <= lim.upto
    union all
    select (t.starts_on + make_interval(months => k * case t.every when 'month' then 1 when '3mo' then 3 when '6mo' then 6 else 12 end))::date
      from generate_series(0, 1200) k
      where t.every in ('month', '3mo', '6mo', '12mo')
        and (t.starts_on + make_interval(months => k * case t.every when 'month' then 1 when '3mo' then 3 when '6mo' then 6 else 12 end))::date <= lim.upto
  ) s
  where coalesce(t.fee, 0) > 0
$$;

-- A fixed term's end, from its start and length (months are calendar months, so 31 January + 1 month is
-- 28 February, as Postgres and terms.js both do it).
create function public.money_term_end(p_start date, p_kind text, p_len integer) returns date
  language sql immutable set search_path = ''
as $$
  select case p_kind
    when 'weeks' then p_start + p_len * 7
    when 'months' then (p_start + make_interval(months => p_len))::date
    else null
  end
$$;

-- ---------- writing a term ----------
-- Adds or changes the caller's term for one client. p: { id?, client_ref, link_id?, name, starts_on, kind, len,
-- ends_on, fee, currency, every, note }. Changing the fee, the currency or how often of a term that started before
-- today closes it ("changed") and opens a new one from today, so recurring income keeps what was charged when.
create function public.client_term_put(p jsonb) returns public.client_terms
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
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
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
        currency, every, note, outcome, outcome_on, follow_on)
      values (me, v_ref, v_link, left(coalesce(p ->> 'name', old.name), 40), v_today, v_kind, v_len,
        v_end, v_fee, v_cur, v_every,
        nullif(left(coalesce(p ->> 'note', old.note, ''), 500), ''), old.outcome, old.outcome_on, old.follow_on)
      returning * into r;
    update public.client_terms t set next_id = r.id where t.id = old.id;
    return r;
  end if;

  if old.id is not null then
    update public.client_terms t set
        name = left(coalesce(p ->> 'name', t.name), 40),
        starts_on = v_start, kind = v_kind, len = v_len, ends_on = v_end, fee = v_fee, currency = v_cur,
        every = v_every, note = nullif(left(coalesce(p ->> 'note', ''), 500), ''), updated_at = now()
      where t.id = old.id
      returning * into r;
    return r;
  end if;

  insert into public.client_terms (coach_id, client_ref, link_id, name, starts_on, kind, len, ends_on, fee,
      currency, every, note)
    values (me, v_ref, v_link, left(coalesce(p ->> 'name', ''), 40), v_start, v_kind, v_len, v_end, v_fee, v_cur,
      v_every, nullif(left(coalesce(p ->> 'note', ''), 500), ''))
    returning * into r;
  return r;
exception
  when unique_violation then raise exception 'open' using errcode = '23505';
end;
$$;

-- A term typed by mistake. Its payments stay, without a term.
create function public.client_term_drop(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.client_terms t where t.id = p_id and t.coach_id = (select auth.uid());
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end;
$$;

-- Every term of the caller's, newest first, with what each has been paid (so the app can show what is owed
-- without a second call). Never another coach's.
create function public.client_terms_mine() returns table (term public.client_terms, paid numeric)
  language sql stable security definer set search_path = ''
as $$
  select t, coalesce((select sum(p.amount) from public.coach_sale_payments p
      where p.term_id = t.id and p.ws = t.coach_id and p.kind = 'fee' and p.currency = t.currency), 0)
    from public.client_terms t
    where t.coach_id = (select auth.uid())
    order by t.starts_on desc, t.created_at desc
$$;

-- ---------- when the coaching ends, the term ends with it ----------
create function public.client_terms_on_end() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
begin
  update public.client_terms t
    set ended_on = greatest(d, t.starts_on), closed = 'left', updated_at = now()
    where t.link_id = old.id and t.ended_on is null;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger client_terms_link_ended after update of status on public.coach_links
  for each row when (new.status = 'ended' and old.status is distinct from 'ended')
  execute function public.client_terms_on_end();
-- a deleted account takes its links with it; the coach's term is kept and closed
create trigger client_terms_link_gone before delete on public.coach_links
  for each row execute function public.client_terms_on_end();

-- ---------- payments a coach logs ----------
-- p: { id?, kind ('fee' | 'pack' | 'other'), client_ref, term_id?, paid_on, amount, currency, how, ref, note }.
-- A sale's payments are the Sales area's (sales_pay_*); this never writes or changes one.
create function public.money_pay_put(p jsonb) returns public.coach_sale_payments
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
  insert into public.coach_sale_payments (ws, kind, client_ref, term_id, paid_on, amount, currency, how, ref, note,
      src, by)
    values (me, v_kind, v_ref, v_term,
      coalesce(nullif(p ->> 'paid_on', '')::date, (now() at time zone 'Europe/Dublin')::date),
      (p ->> 'amount')::numeric, v_cur, left(coalesce(p ->> 'how', ''), 16),
      nullif(left(coalesce(p ->> 'ref', ''), 80), ''), nullif(left(coalesce(p ->> 'note', ''), 300), ''),
      'typed', me)
    returning * into r;
  return r;
end;
$$;

create function public.money_pay_drop(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.coach_sale_payments x
    where x.id = p_id and x.ws = (select auth.uid()) and x.sale_id is null and x.src = 'typed';
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end;
$$;

-- The caller's payments between two dates (sales' included, which the Money page lists by client), newest first.
create function public.money_pays(p_from date, p_to date) returns setof public.coach_sale_payments
  language sql stable security definer set search_path = ''
as $$
  select * from public.coach_sale_payments x
    where x.ws = (select auth.uid()) and x.paid_on between p_from and p_to
    order by x.paid_on desc, x.created_at desc
    limit 2000
$$;

-- ---------- the figures ----------
-- One row a figure and a currency, for one coach between two dates (inclusive). A figure "on the day" is read on
-- p_to, or today if p_to is later. Keys:
--   cash_collected       payments received in the period (typed, and from Stripe), less refunds
--   mrr                  recurring income on the day: every active fee as a month's worth
--   mrr_new / mrr_lost   recurring income of fees that started, or of clients who left, in the period
--   mrr_changed          the difference made by fees changed in the period
--   clients_paying       clients with a fee active on the day (currency '')
--   renewals_due_30      fixed terms ending in the 30 days after the day with no outcome; value is the count,
--                        and renewals_at_stake is their recurring income
--   renewals_overdue     fixed terms whose end has passed with nothing recorded (currency '')
--   outstanding          fees fallen due up to the day, less what was paid towards them
--   missed               fees fallen due more than 3 days before the day, less what was paid towards them
--   paying_left          paying clients whose coaching ended in the period (currency '')
--   paying_churn         paying_left over clients paying on the period's first day, 0 to 1 (currency '')
--   avg_client_value     all cash collected from clients who have left, over how many left; left_out says
--                        'estimate' when fewer than five have left
-- n is how many clients or payments are behind a figure.
create function public.money_fig_core(p_ws uuid, p_from date, p_to date)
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
      from public.coach_sale_payments x where x.ws = p_ws
    union all
    -- payments taken through Stripe (only once a coach takes payments in Ember)
    select (r.at at time zone 'Europe/Dublin')::date, r.amount / 100.0, upper(r.currency), q.link_id::text, null::uuid, 'fee'
      from public.pay_receipts r left join public.pay_requests q on q.id = r.request_id
      where r.coach_id = p_ws
  ),
  -- what has fallen due on each term up to the day, and the late part of it, against what was paid towards it
  -- (counted in money: a part payment takes off what it paid, a refund puts it back)
  owed as (
    select t.id, t.currency, t.fee,
           count(dd.due) * t.fee as due_sum,
           count(dd.due) filter (where dd.due < d - 3) * t.fee as late_sum,
           coalesce((select sum(p.amount) from pays p where p.term_id = t.id and p.kind = 'fee'
                  and p.currency = t.currency), 0) as paid
      from public.client_terms t, lateral public.money_due_dates(t, d) dd(due)
      where t.coach_id = p_ws and coalesce(t.fee, 0) > 0
      group by t.id, t.currency, t.fee
  ),
  -- clients who left, by the term that closed so
  gone as (
    select distinct on (t.client_ref) t.client_ref, t.ended_on, t.fee
      from public.client_terms t where t.coach_id = p_ws and t.closed = 'left' and t.ended_on <= d
      order by t.client_ref, t.ended_on desc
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
    from public.client_terms t join public.client_terms o on o.next_id = t.id and o.closed = 'changed' and o.currency = t.currency
    where t.coach_id = p_ws and t.starts_on between p_from and p_to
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
  select 'outstanding', u.currency, sum(greatest(u.due_sum - u.paid, 0)),
      (count(*) filter (where u.due_sum > u.paid))::integer, null
    from owed u group by u.currency having sum(greatest(u.due_sum - u.paid, 0)) > 0
  union all
  select 'missed', u.currency, sum(greatest(u.late_sum - u.paid, 0)),
      (count(*) filter (where u.late_sum > u.paid))::integer, null
    from owed u group by u.currency having sum(greatest(u.late_sum - u.paid, 0)) > 0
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
revoke all on function public.money_fig_core(uuid, date, date) from public, anon, authenticated;

-- The caller's figures for a period, each with the same figure for the period just before it. With p_by 'week'
-- or 'month' the period is cut into Monday-to-Sunday weeks or calendar months and each comes back as its own
-- set of rows, dated by bucket (its first day). A figure with nothing behind it is simply absent.
create function public.money_figures(p_from date, p_to date, p_by text default null)
  returns table (key text, currency text, bucket date, value numeric, n integer, prev numeric, left_out text)
  language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  b date;
  e date;
  len integer;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3700 then
    raise exception 'period' using errcode = '22023';
  end if;
  if p_by is not null and p_by not in ('week', 'month') then raise exception 'by' using errcode = '22023'; end if;
  b := case p_by when 'week' then date_trunc('week', p_from)::date when 'month' then date_trunc('month', p_from)::date
         else p_from end;
  while b <= p_to loop
    e := case p_by when 'week' then b + 6 when 'month' then (b + interval '1 month')::date - 1 else p_to end;
    len := e - b + 1;
    return query
      select coalesce(c.key, pv.key), coalesce(c.currency, pv.currency), b, c.value, coalesce(c.n, 0),
             pv.value, c.left_out
        from public.money_fig_core(me, b, e) c
        full join public.money_fig_core(me, b - len, b - 1) pv on pv.key = c.key and pv.currency = c.currency;
    b := e + 1;
  end loop;
end;
$$;

revoke all on function public.money_month_worth(public.client_terms) from public, anon;
revoke all on function public.money_active(public.client_terms, date) from public, anon;
revoke all on function public.money_due_dates(public.client_terms, date) from public, anon;
revoke all on function public.client_term_put(jsonb) from public, anon;
revoke all on function public.client_term_drop(uuid) from public, anon;
revoke all on function public.client_terms_mine() from public, anon;
revoke all on function public.money_pay_put(jsonb) from public, anon;
revoke all on function public.money_pay_drop(uuid) from public, anon;
revoke all on function public.money_pays(date, date) from public, anon;
revoke all on function public.money_figures(date, date, text) from public, anon;
grant execute on function public.client_term_put(jsonb) to authenticated;
grant execute on function public.client_term_drop(uuid) to authenticated;
grant execute on function public.client_terms_mine() to authenticated;
grant execute on function public.money_pay_put(jsonb) to authenticated;
grant execute on function public.money_pay_drop(uuid) to authenticated;
grant execute on function public.money_pays(date, date) to authenticated;
grant execute on function public.money_figures(date, date, text) to authenticated;
revoke all on function public.client_terms_on_end() from public, anon, authenticated;
