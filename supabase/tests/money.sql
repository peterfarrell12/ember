-- Money, wave A (20270415100000_money_seams.sql): a term named by its sale, one schedule of what is owed, one
-- ledger with Stripe in it, renewal outcomes and the renewal rate, why a client left, a fee logged towards a
-- sale's plan, the daily alerts with no amount, and an admin's card. The same cases as web/test/money.test.mjs.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/money.sql
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.fig(p_key text, p_cur text, p_from date, p_to date) returns numeric language sql as $$
  select f.value from public.money_figures(p_from, p_to) f where f.key = p_key and f.currency = p_cur
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000e101', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000e102', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000e103', 'brian@test.invalid'),
  ('00000000-0000-0000-0000-00000000e105', 'other@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('20000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-00000000e102', 'ME1', 'active', 'Coach', 'Aoife Byrne', now() - interval '70 days'),
  ('20000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-00000000e103', 'ME2', 'active', 'Coach', 'Brian', now() - interval '40 days');

do $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  me constant uuid := '00000000-0000-0000-0000-00000000e101';
  lead_ uuid;
  sale_ uuid;
  t1 public.client_terms; t2 public.client_terms; tn public.client_terms; tx public.client_terms;
  p public.coach_sale_payments;
  j jsonb;
  v numeric; n integer; ok boolean;
begin
  -- Aoife was a lead; her sale: 1,200, a deposit of 200 sixty days ago, then 500 thirty days ago and 500 in two days
  insert into public.coach_leads (ws, first, last, link_id, kind, stage)
    values (me, 'Aoife', 'Byrne', '20000000-0000-0000-0000-0000000000e1', 'won', 'won') returning id into lead_;
  insert into public.coach_sales (lead_id, ws, value, offer, body)
    values (lead_, me, 1200, '12 weeks', jsonb_build_object('plan', jsonb_build_object(
      'dep', jsonb_build_object('amount', 200, 'due', d - 60),
      'inst', jsonb_build_array(jsonb_build_object('id', 'i1', 'due', d - 30, 'amount', 500),
                                jsonb_build_object('id', 'i2', 'due', d + 2, 'amount', 500)))))
    returning id into sale_;
  insert into public.coach_sale_payments (sale_id, ws, kind, paid_on, amount, currency, ref, src, by)
    values (sale_, me, 'sale', d - 60, 200, 'EUR', 'dep', 'typed', me);

  -- A1: another coach cannot name this sale; the coach's own term names it
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000e105');
  begin
    perform public.client_term_put(jsonb_build_object('client_ref', 'h:x', 'kind', 'rolling', 'sale_id', sale_));
  exception when others then null;
  end;
  perform 1 from public.client_terms t where t.sale_id = sale_;
  if found then raise exception 'another coach named a sale not theirs'; end if;

  perform pg_temp.as_user(me::text);
  t1 := public.client_term_put(jsonb_build_object('link_id', '20000000-0000-0000-0000-0000000000e1', 'name', 'Aoife B.',
    'starts_on', d - 60, 'kind', 'months', 'len', 3, 'fee', 400, 'every', 'month', 'sale_id', sale_));
  if t1.sale_id is distinct from sale_ then raise exception 'the term names its sale: %', row_to_json(t1); end if;
  -- Brian: rolling, 100 a month, from 40 days ago, paid once
  t2 := public.client_term_put(jsonb_build_object('link_id', '20000000-0000-0000-0000-0000000000e2', 'name', 'Brian',
    'starts_on', d - 40, 'kind', 'rolling', 'fee', 100, 'every', 'month'));
  perform public.money_pay_put(jsonb_build_object('term_id', t2.id, 'amount', 100, 'paid_on', d - 40));

  -- A2: one schedule. Aoife owes the plan's parts once (i1 late, i2 to come); her term's own months fall inside
  -- the plan, so they are not owed again. Brian owes one month, late.
  j := public.money_owed();
  if jsonb_array_length(j) <> 3 then raise exception 'three rows owed: %', j; end if;
  if (select count(*) from jsonb_array_elements(j) x where x ->> 'k' = 'part') <> 2 then raise exception 'two parts: %', j; end if;
  if (select (x ->> 'client_ref') from jsonb_array_elements(j) x where x ->> 'ref' = 'i1')
       <> '20000000-0000-0000-0000-0000000000e1' then raise exception 'a part is filed under the client: %', j; end if;
  -- round two: the same schedule read ahead; today's is the same as money_owed, a month on Brian owes one more
  if public.money_owed_ahead(0) <> j then raise exception 'ahead by nought is money_owed: %', public.money_owed_ahead(0); end if;
  if public.money_owed_ahead(-9) <> j then raise exception 'a day gone by is read as today'; end if;
  if (select (x ->> 'left')::numeric from jsonb_array_elements(public.money_owed_ahead(31)) x where x ->> 'name' = 'Brian')
       is distinct from 200 then raise exception 'a month ahead Brian owes two months: %', public.money_owed_ahead(31); end if;
  if public.money_owed_ahead(500) <> public.money_owed_ahead(62) then raise exception 'no further than 62 days'; end if;
  v := pg_temp.fig('outstanding', 'EUR', d, d);
  if v is distinct from 600 then raise exception 'outstanding is i1 and one month of Brian, once: %', v; end if;
  v := pg_temp.fig('missed', 'EUR', d, d);
  if v is distinct from 600 then raise exception 'missed: %', v; end if;

  -- A3: a payment Stripe took for Brian comes off his term: the request names it by itself
  insert into public.pay_requests (code, coach_id, link_id, name, amount, currency, every, status)
    values ('test-money-request-000000001', me, '20000000-0000-0000-0000-0000000000e2', 'Coaching', 10000, 'eur', 'month', 'active');
  if (select q.term_id from public.pay_requests q where q.code = 'test-money-request-000000001') is distinct from t2.id then
    raise exception 'a request names the client''s open term';
  end if;
  insert into public.pay_receipts (id, request_id, coach_id, amount, currency, at)
    select 'in_test_money_1', q.id, me, 10000, 'eur', now() from public.pay_requests q where q.code = 'test-money-request-000000001';
  if (select count(*) from public.money_ledger(d - 90, d) x where x.src = 'stripe' and x.term_id = t2.id) <> 1 then
    raise exception 'the ledger lists Stripe''s payment against the term';
  end if;
  if (select count(*) from public.money_ledger(d - 90, d) x where x.kind = 'sale' and x.who = 'Aoife Byrne') <> 1 then
    raise exception 'a sale''s payment names the lead';
  end if;
  v := pg_temp.fig('outstanding', 'EUR', d, d);
  if v is distinct from 500 then raise exception 'Stripe''s payment paid Brian''s month: %', v; end if;
  v := pg_temp.fig('cash_collected', 'EUR', d, d);
  if v is distinct from 100 then raise exception 'cash today is Stripe''s 100: %', v; end if;

  -- a fee logged on Aoife's term goes to her plan first, as Sales would log it
  p := public.money_pay_put(jsonb_build_object('term_id', t1.id, 'amount', 500, 'paid_on', d));
  if p.sale_id is distinct from sale_ or p.ref <> 'i1' then raise exception 'the fee paid the plan''s late part: %', row_to_json(p); end if;
  v := pg_temp.fig('missed', 'EUR', d, d);
  if v is not null then raise exception 'nothing is missed after it: %', v; end if;
  -- removing it from Money goes the way Sales removes it
  perform public.money_pay_drop(p.id);
  if pg_temp.fig('missed', 'EUR', d, d) is distinct from 500 then raise exception 'removed through Sales'; end if;

  -- A5: Aoife's term ends in about 30 days. Talking keeps it to settle; renewed starts the next from its end
  tx := public.client_term_outcome(t1.id, jsonb_build_object('outcome', 'talk', 'follow_on', d + 5));
  if tx.outcome <> 'talk' or tx.follow_on <> d + 5 then raise exception 'talk: %', row_to_json(tx); end if;
  tn := public.client_term_outcome(t1.id, jsonb_build_object('outcome', 'renewed', 'len', 3, 'fee', 450));
  select * into tx from public.client_terms where id = t1.id;
  if tx.closed <> 'renewed' or tx.ended_on <> t1.ends_on or tx.next_id <> tn.id or tn.starts_on <> t1.ends_on
     or tn.fee <> 450 then
    raise exception 'renewed: % then %', row_to_json(tx), row_to_json(tn);
  end if;
  -- recurring income today is still the old fee; the day the next starts it is the new one
  if pg_temp.fig('mrr', 'EUR', d, d) is distinct from 500 then raise exception 'mrr today: %', pg_temp.fig('mrr', 'EUR', d, d); end if;
  -- a rolling term has no end to renew
  begin
    perform public.client_term_outcome(t2.id, jsonb_build_object('outcome', 'renewed'));
    raise exception 'a rolling term took an outcome';
  exception when invalid_parameter_value then null;
  end;
  -- taken back: the next term goes, this one is open again
  tx := public.client_term_outcome_undo(t1.id);
  if tx.ended_on is not null or tx.outcome is not null then raise exception 'undo: %', row_to_json(tx); end if;
  perform 1 from public.client_terms where id = tn.id;
  if found then raise exception 'the next term went with the undo'; end if;

  -- renewal_rate: four settled is not enough; five is
  for n in 1..4 loop
    insert into public.client_terms (coach_id, client_ref, name, starts_on, kind, len, ends_on, fee, every, outcome, outcome_on)
      values (me, 'h:r' || n, 'R' || n, d - 100, 'months', 3, d - 10 + n, 100, 'month',
              case when n <= 3 then 'renewed' else 'not' end, d);
  end loop;
  if pg_temp.fig('renewal_rate', '', d - 30, d) is not null then raise exception 'no rate under five'; end if;
  insert into public.client_terms (coach_id, client_ref, name, starts_on, kind, len, ends_on, fee, every, outcome, outcome_on)
    values (me, 'h:r5', 'R5', d - 100, 'months', 3, d - 2, 100, 'month', 'extended', d);
  if pg_temp.fig('renewal_rate', '', d - 30, d) is distinct from 0.8 then
    raise exception 'renewal rate: %', pg_temp.fig('renewal_rate', '', d - 30, d);
  end if;

  -- why a client left: kept on the term their leaving closed
  update public.coach_links set status = 'ended' where id = '20000000-0000-0000-0000-0000000000e2';
  if not public.client_term_left('20000000-0000-0000-0000-0000000000e2', 'price') then raise exception 'why kept'; end if;
  if (select left_why from public.client_terms where id = t2.id) <> 'price' then raise exception 'the reason is on the closed term'; end if;
  begin
    perform public.client_term_left('20000000-0000-0000-0000-0000000000e2', 'sick');
    raise exception 'a reason outside the list';
  exception when invalid_parameter_value then null;
  end;

  -- A6: the daily look queues pushes with no amount in them (only for a coach with a device)
  insert into public.push_subs (user_id, kind, token) values (me, 'web', 'test-token-money-0001');
  insert into public.client_terms (coach_id, client_ref, name, starts_on, kind, len, ends_on, fee, every)
    values (me, 'h:soon', 'Ciara Walsh', d - 80, 'months', 3, d + 10, 100, 'month');
  perform set_config('request.jwt.claim.sub', '', true);
  n := public.money_tick();
  if n < 1 then raise exception 'the daily look found nothing: %', n; end if;
  if exists (select 1 from public.push_queue q where q.user_id = me and q.kind = 'money' and (q.body ~ '[€£0-9]' or q.title ~ '[€£0-9]')) then
    raise exception 'a money push said a figure';
  end if;
  if public.money_tick() <> 0 then raise exception 'each alert is told once'; end if;

  -- A7: only an Ember admin reads what is live
  perform pg_temp.as_user(me::text);
  begin
    perform public.money_admin_state();
    raise exception 'a coach read the admin card';
  exception when others then
    if sqlerrm <> 'not_allowed' then raise; end if;
  end;
  insert into public.ember_admins (user_id) values (me);
  j := public.money_admin_state();
  if (j ->> 'typed_coaches')::int < 1 then raise exception 'admin card: %', j; end if;
end;
$$;

select 'all checks passed';
rollback;
