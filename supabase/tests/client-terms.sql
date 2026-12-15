-- A client's term and fee, payments a coach logs, and money_figures: who may write and read them, and every
-- figure's definition on a small known business. The same cases are in web/test/terms.test.mjs for terms.js.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/client-terms.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
-- one figure from money_figures for the caller
create function pg_temp.fig(p_key text, p_cur text, p_from date, p_to date) returns numeric language sql as $$
  select f.value from public.money_figures(p_from, p_to) f where f.key = p_key and f.currency = p_cur
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000f101', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000f102', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000f103', 'brian@test.invalid'),
  ('00000000-0000-0000-0000-00000000f105', 'other-coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000f106', 'dara@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000f101', '00000000-0000-0000-0000-00000000f102', 'FT1', 'active', 'Coach', 'Aoife Byrne', now() - interval '60 days'),
  ('10000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000f101', '00000000-0000-0000-0000-00000000f103', 'FT2', 'active', 'Coach', 'Brian', now() - interval '40 days'),
  ('10000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-00000000f105', '00000000-0000-0000-0000-00000000f106', 'FT4', 'active', 'Other', 'Dara', now() - interval '10 days');

do $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  t1 public.client_terms; t2 public.client_terms; t3 public.client_terms; t4 public.client_terms; p2 public.coach_sale_payments; p3 public.coach_sale_payments;
  tn public.client_terms;
  p public.coach_sale_payments;
  v numeric; n integer; ok boolean;
begin
  -- a client cannot give themselves a term on their coach's link
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f102');
  begin
    perform public.client_term_put(jsonb_build_object('link_id', '10000000-0000-0000-0000-0000000000f1',
      'kind', 'rolling', 'fee', 1, 'every', 'month'));
    raise exception 'a client should not write a term';
  exception when insufficient_privilege then null;
  end;
  -- another coach cannot put a term on this coach's client
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f105');
  begin
    perform public.client_term_put(jsonb_build_object('link_id', '10000000-0000-0000-0000-0000000000f1',
      'kind', 'rolling', 'fee', 1, 'every', 'month'));
    raise exception 'another coach should not write a term';
  exception when insufficient_privilege then null;
  end;

  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f101');
  -- Aoife: rolling, EUR 100 a month, from 40 days ago
  t1 := public.client_term_put(jsonb_build_object('link_id', '10000000-0000-0000-0000-0000000000f1', 'name', 'Aoife B.',
    'starts_on', d - 40, 'kind', 'rolling', 'fee', 100, 'currency', 'eur', 'every', 'month'));
  if t1.client_ref <> '10000000-0000-0000-0000-0000000000f1' or t1.ends_on is not null or t1.currency <> 'EUR' then
    raise exception 'a rolling term on a link: %', row_to_json(t1);
  end if;
  -- a second open term for the same client is refused
  begin
    perform public.client_term_put(jsonb_build_object('link_id', '10000000-0000-0000-0000-0000000000f1',
      'kind', 'rolling', 'fee', 5));
    raise exception 'two open terms for one client';
  exception when unique_violation then null;
  end;
  -- someone added by hand: 12 weeks, EUR 30 a week, from 14 days ago
  t2 := public.client_term_put(jsonb_build_object('client_ref', 'h:abc', 'name', 'Eoin', 'starts_on', d - 14,
    'kind', 'weeks', 'len', 12, 'fee', 30, 'every', 'week'));
  if t2.ends_on <> d - 14 + 84 then raise exception '12 weeks should end 84 days on, got %', t2.ends_on; end if;
  -- Brian: 3 months, EUR 450 paid in full, from 30 days ago
  t3 := public.client_term_put(jsonb_build_object('link_id', '10000000-0000-0000-0000-0000000000f2', 'name', 'Brian',
    'starts_on', d - 30, 'kind', 'months', 'len', 3, 'fee', 450, 'every', 'full'));
  if t3.ends_on <> (d - 30 + interval '3 months')::date then raise exception '3 months end, got %', t3.ends_on; end if;
  -- a client ref that is neither a link nor a hand-added client is refused
  begin
    perform public.client_term_put(jsonb_build_object('client_ref', 'someone', 'kind', 'rolling'));
    raise exception 'a stray client ref should be refused';
  exception when invalid_parameter_value then null;
  end;
  -- a four-week term ending in 8 days: a renewal due
  t4 := public.client_term_put(jsonb_build_object('client_ref', 'h:due', 'name', 'Fiona', 'starts_on', d - 20,
    'kind', 'weeks', 'len', 4, 'fee', 200, 'every', 'full'));

  -- recurring income: 100 + 30 x 52 / 12 (130) + 450 over 3 months of days + 200 over 4 weeks of days
  v := pg_temp.fig('mrr', 'EUR', d, d);
  if v <> round(100 + 130 + 450 / ((t3.ends_on - t3.starts_on) * 12.0 / 365) + 200 / (28 * 12.0 / 365), 2) then
    raise exception 'mrr, got %', v;
  end if;
  if pg_temp.fig('clients_paying', '', d, d) <> 4 then raise exception 'clients paying'; end if;
  if pg_temp.fig('renewals_due_30', '', d, d) <> 1 then raise exception 'renewals due'; end if;

  -- payments: Aoife's first month, Brian in full; nothing for Eoin or Fiona yet
  perform public.money_pay_put(jsonb_build_object('term_id', t1.id, 'kind', 'fee', 'amount', 100,
    'paid_on', d - 40, 'how', 'bank'));
  p := public.money_pay_put(jsonb_build_object('term_id', t3.id, 'kind', 'fee', 'amount', 450, 'paid_on', d - 29,
    'how', 'cash'));
  if p.currency <> 'EUR' or p.src <> 'typed' or p.ws <> '00000000-0000-0000-0000-00000000f101' then
    raise exception 'a payment is the coach''s own, typed, in the term''s currency';
  end if;
  -- a pack, with no term
  perform public.money_pay_put(jsonb_build_object('client_ref', 'h:abc', 'kind', 'pack', 'amount', 60, 'paid_on', d));
  -- a sale is never written here
  begin
    perform public.money_pay_put(jsonb_build_object('client_ref', 'h:abc', 'kind', 'sale', 'amount', 1));
    raise exception 'a sale payment should be refused';
  exception when invalid_parameter_value then null;
  end;
  if pg_temp.fig('cash_collected', 'EUR', d - 60, d) <> 610 then raise exception 'cash collected'; end if;
  -- owed: Aoife's second month (due about 10 days ago), Eoin's 3 weeks (two more than 3 days late), Fiona in full
  if pg_temp.fig('outstanding', 'EUR', d, d) <> 100 + 90 + 200 then
    raise exception 'outstanding, got %', pg_temp.fig('outstanding', 'EUR', d, d);
  end if;
  if pg_temp.fig('missed', 'EUR', d, d) <> 100 + 60 + 200 then
    raise exception 'missed, got %', pg_temp.fig('missed', 'EUR', d, d);
  end if;
  -- counted in money: a part payment towards Fiona's fee takes off what it paid, a refund puts it back
  p2 := public.money_pay_put(jsonb_build_object('term_id', t4.id, 'kind', 'fee', 'amount', 50, 'paid_on', d - 1));
  if pg_temp.fig('outstanding', 'EUR', d, d) <> 100 + 90 + 150 then
    raise exception 'outstanding after a part payment, got %', pg_temp.fig('outstanding', 'EUR', d, d);
  end if;
  if pg_temp.fig('missed', 'EUR', d, d) <> 100 + 60 + 150 then
    raise exception 'missed after a part payment, got %', pg_temp.fig('missed', 'EUR', d, d);
  end if;
  p3 := public.money_pay_put(jsonb_build_object('term_id', t4.id, 'kind', 'fee', 'amount', -20, 'paid_on', d));
  if pg_temp.fig('outstanding', 'EUR', d, d) <> 100 + 90 + 170 then
    raise exception 'outstanding after a refund, got %', pg_temp.fig('outstanding', 'EUR', d, d);
  end if;
  perform public.money_pay_drop(p2.id);
  perform public.money_pay_drop(p3.id);
  if pg_temp.fig('outstanding', 'EUR', d, d) <> 100 + 90 + 200 then raise exception 'payments removed'; end if;

  -- the other coach sees nothing of it, and nobody reads the table directly
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f105');
  select count(*) into n from public.client_terms_mine();
  if n <> 0 then raise exception 'another coach should see no terms'; end if;
  if exists (select 1 from public.money_figures(d - 60, d)) then raise exception 'another coach sees no figures'; end if;
  select count(*) into n from public.money_pays(d - 60, d);
  if n <> 0 then raise exception 'another coach should see no payments'; end if;
  begin
    perform public.money_pay_drop(p.id);
    raise exception 'another coach should not remove a payment';
  exception when no_data_found then null;
  end;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f102');
  if exists (select 1 from public.money_figures(d - 60, d)) then raise exception 'a client sees no figures'; end if;
  set local role authenticated;
  begin
    perform 1 from public.client_terms;
    raise exception 'the table should not be readable';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.money_fig_core('00000000-0000-0000-0000-00000000f101', d, d);
    raise exception 'the core counter is not for the app';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- a new fee for Aoife: the old one closes as changed, the new one runs from today
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f101');
  tn := public.client_term_put(jsonb_build_object('id', t1.id, 'kind', 'rolling', 'fee', 120, 'every', 'month'));
  if tn.id = t1.id or tn.starts_on <> d then raise exception 'a new fee should open a new term from today'; end if;
  select * into t1 from public.client_terms where id = t1.id;
  if t1.closed <> 'changed' or t1.next_id <> tn.id or t1.ended_on <> d then raise exception 'the old fee closes'; end if;
  if pg_temp.fig('mrr_changed', 'EUR', d, d) <> 20 then raise exception 'mrr changed'; end if;
  if pg_temp.fig('mrr_new', 'EUR', d - 40, d) <> round(100 + 130 + 450 / ((t3.ends_on - t3.starts_on) * 12.0 / 365)
      + 200 / (28 * 12.0 / 365), 2) then
    raise exception 'mrr new should count each client''s first fee only, got %', pg_temp.fig('mrr_new', 'EUR', d - 40, d);
  end if;
  -- a closed term cannot be changed
  begin
    perform public.client_term_put(jsonb_build_object('id', t1.id, 'fee', 1));
    raise exception 'a closed term should not change';
  exception when invalid_parameter_value then null;
  end;

  -- the coach ends Aoife's coaching: her term closes as left
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000f1', 'end');
  select * into tn from public.client_terms where id = tn.id;
  if tn.closed <> 'left' or tn.ended_on <> d then raise exception 'ending the coaching closes the term'; end if;
  if pg_temp.fig('paying_left', '', d, d) <> 1 then raise exception 'paying left'; end if;
  if pg_temp.fig('mrr_lost', 'EUR', d, d) <> 120 then raise exception 'mrr lost'; end if;
  if pg_temp.fig('clients_paying', '', d, d) <> 3 then raise exception 'clients paying after one left'; end if;
  if pg_temp.fig('paying_churn', '', d, d) <> 0.25 then
    raise exception 'churn, got %', pg_temp.fig('paying_churn', '', d, d);
  end if;
  select f.value into v from public.money_figures(d, d) f where f.key = 'avg_client_value';
  select f.left_out = 'estimate' into ok from public.money_figures(d, d) f where f.key = 'avg_client_value';
  if v <> 100 or not ok then raise exception 'average client value 100, marked estimate, got %', v; end if;
  -- the figure for the period before is beside it
  select f.prev into v from public.money_figures(d, d) f where f.key = 'cash_collected' and f.currency = 'EUR';
  if v is not null then raise exception 'nothing was paid yesterday, got %', v; end if;
  -- by month, each month comes back dated by its first day
  select count(distinct f.bucket) into n from public.money_figures(d - 60, d, 'month') f;
  if n < 2 then raise exception 'figures by month'; end if;

  -- a deleted account keeps the coach's term, closed
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f101');
  delete from public.coach_links where id = '10000000-0000-0000-0000-0000000000f2';
  select * into t3 from public.client_terms where id = t3.id;
  if t3.closed <> 'left' or t3.link_id is not null then raise exception 'a gone account closes the term'; end if;

  -- removing a payment of one's own
  perform public.money_pay_drop(p.id);
  select count(*) into n from public.coach_sale_payments where id = p.id;
  if n <> 0 then raise exception 'the payment should be gone'; end if;
  -- removing a term keeps its payments, without it
  perform public.client_term_drop(t2.id);
  select count(*) into n from public.coach_sale_payments where client_ref = 'h:abc';
  if n <> 1 then raise exception 'payments stay when a term is removed'; end if;
end;
$$;

select 'all checks passed';
rollback;
