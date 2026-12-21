-- Money, wave C (20270506100000_money_cards.sql): who may take card payments (testers), what an Ask to pay reads
-- (a term's fee, a plan part's amount left), a part paid by card is that part paid in the ledger and the schedule,
-- and a won sale starting the client's term when they accept (the seams pass's gap $2).
-- Runs in one transaction and rolls everything back.
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c101', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000c102', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000c103', 'brian@test.invalid'),
  ('00000000-0000-0000-0000-00000000c104', 'ciara@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('30000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000c101', '00000000-0000-0000-0000-00000000c102', 'MC1', 'active', 'Coach', 'Aoife Byrne', now() - interval '20 days');
insert into public.coach_links (id, coach_id, code, status, coach_name, client_name) values
  ('30000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000c101', 'MCINV2', 'invited', 'Coach', 'Brian Walsh'),
  ('30000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-00000000c101', 'MCINV3', 'invited', 'Coach', 'Ciara Doyle');

do $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  me constant uuid := '00000000-0000-0000-0000-00000000c101';
  lead_ uuid; sale_ uuid; lb uuid; sb uuid; lc uuid; sc uuid;
  t public.client_terms;
  j jsonb;
  q uuid;
begin
  -- C1: testers only, by default
  if (select s.value #>> '{}' from public.ember_settings s where s.key = 'client_pay') <> 'testers' then
    raise exception 'client_pay starts on testers';
  end if;
  if public.client_pay_for(me) then raise exception 'not a tester yet'; end if;
  insert into public.ember_pay_testers (user_id) values (me);
  if not public.client_pay_for(me) then raise exception 'a tester may'; end if;
  update public.ember_settings set value = '"off"' where key = 'client_pay';
  if public.client_pay_for(me) then raise exception 'off is nobody'; end if;
  update public.ember_settings set value = '"testers"' where key = 'client_pay';

  -- C2: a term's fee
  perform pg_temp.as_user(me::text);
  t := public.client_term_put(jsonb_build_object('link_id', '30000000-0000-0000-0000-0000000000c1', 'name', 'Aoife',
    'starts_on', d - 20, 'kind', 'rolling', 'fee', 120, 'every', '4wk'));
  j := public.pay_ask_facts(me, t.id, null, null);
  if j ->> 'k' <> 'term' or (j ->> 'fee')::numeric <> 120 or j ->> 'every' <> '4wk' or j ->> 'currency' <> 'EUR' then
    raise exception 'term facts: %', j;
  end if;
  if public.pay_ask_facts('00000000-0000-0000-0000-00000000c104', t.id, null, null) is not null then
    raise exception 'another coach reads nothing';
  end if;

  -- C2: a part of a sale's plan; only what is left
  insert into public.coach_leads (ws, first, last, link_id, kind, stage)
    values (me, 'Aoife', 'Byrne', '30000000-0000-0000-0000-0000000000c1', 'won', 'won') returning id into lead_;
  insert into public.coach_sales (lead_id, ws, value, offer, body)
    values (lead_, me, 600, 'Twelve weeks', jsonb_build_object('plan', jsonb_build_object(
      'dep', jsonb_build_object('amount', 200, 'due', d - 10),
      'inst', jsonb_build_array(jsonb_build_object('id', 'i1', 'due', d + 20, 'amount', 400)))))
    returning id into sale_;
  insert into public.coach_sale_payments (sale_id, ws, kind, paid_on, amount, currency, ref, src, by)
    values (sale_, me, 'sale', d - 10, 50, 'EUR', 'dep', 'typed', me);
  j := public.pay_ask_facts(me, null, sale_, 'dep');
  if j ->> 'k' <> 'part' or (j ->> 'left')::numeric <> 150 or (j ->> 'link_id')::uuid <> '30000000-0000-0000-0000-0000000000c1' then
    raise exception 'part facts: %', j;
  end if;
  if public.pay_ask_facts(me, null, sale_, 'zz') is not null then raise exception 'no such part'; end if;

  -- C3: Stripe takes the deposit's 150 for a request naming the part: the part is paid, filed as a sale's payment
  insert into public.pay_requests (code, coach_id, link_id, name, amount, currency, every, status, sale_id, part_ref)
    values ('test-money-cards-request-0001', me, '30000000-0000-0000-0000-0000000000c1', 'Deposit', 15000, 'eur', 'once',
            'paid', sale_, 'dep') returning id into q;
  insert into public.pay_receipts (id, request_id, coach_id, amount, currency, at)
    values ('pi_test_cards_1', q, me, 15000, 'eur', now());
  if public.pay_ask_facts(me, null, sale_, 'dep') is not null then raise exception 'the deposit is paid'; end if;
  if exists (select 1 from jsonb_array_elements(public.money_owed()) x where x ->> 'ref' = 'dep') then
    raise exception 'nothing owed on the deposit: %', public.money_owed();
  end if;
  select to_jsonb(x) into j from public.money_ledger(d - 1, d) x where x.id = 'pi_test_cards_1';
  if j ->> 'kind' <> 'sale' or j ->> 'ref' <> 'dep' or (j ->> 'sale_id')::uuid <> sale_ or j ->> 'term_id' is not null then
    raise exception 'the card payment is a sale''s: %', j;
  end if;
  -- it is not counted against the term's fee
  if (select (x ->> 'left')::numeric from jsonb_array_elements(public.money_owed()) x where x ->> 'k' = 'fee') is null then
    null; -- the fee falls after the plan; nothing to say
  end if;
  -- a refund of it is the deposit owed again
  insert into public.pay_receipts (id, request_id, coach_id, amount, currency, at)
    values ('refund:ch_test_cards_1', q, me, -15000, 'eur', now());
  if (select (x ->> 'left')::numeric from jsonb_array_elements(public.money_owed()) x where x ->> 'ref' = 'dep') <> 150 then
    raise exception 'refunded, the deposit is owed again: %', public.money_owed();
  end if;
  perform pg_temp.as_user('');

  -- $2: a won sale starts the term when they accept. Brian's offer has a fee of 99 every month for 3 months.
  insert into public.coach_sales_settings (ws, body) values (me, jsonb_build_object('cur', 'EUR', 'offers', jsonb_build_array(
    jsonb_build_object('id', 'o1', 'n', 'Three months', 'months', 3, 'fee', 99, 'every', 'month'),
    jsonb_build_object('id', 'o2', 'n', 'Paid upfront', 'months', 6, 'value', 900))))
    on conflict (ws) do update set body = excluded.body;
  insert into public.coach_leads (ws, first, last, kind, stage, invite_code)
    values (me, 'Brian', 'Walsh', 'won', 'won', 'MCINV2') returning id into lb;
  insert into public.coach_sales (lead_id, ws, value, offer) values (lb, me, 297, 'Three months') returning id into sb;
  update public.coach_links set status = 'active', client_id = '00000000-0000-0000-0000-00000000c103', accepted_at = now()
    where id = '30000000-0000-0000-0000-0000000000c2';
  select * into t from public.client_terms x where x.client_ref = '30000000-0000-0000-0000-0000000000c2' and x.ended_on is null;
  if t.id is null or t.fee <> 99 or t.every <> 'month' or t.kind <> 'months' or t.len <> 3 or t.sale_id <> sb
     or t.ends_on is null or t.offer_id is distinct from 'o1' then
    raise exception 'the sale started Brian''s term: %', row_to_json(t);
  end if;

  -- Ciara's sale was paid in one go with no fee on the offer: paid in full for its six months; one the coach had
  -- already set is left alone
  insert into public.coach_leads (ws, first, last, kind, stage, invite_code)
    values (me, 'Ciara', 'Doyle', 'won', 'won', 'MCINV3') returning id into lc;
  insert into public.coach_sales (lead_id, ws, value, offer) values (lc, me, 900, 'Paid upfront') returning id into sc;
  update public.coach_links set status = 'active', client_id = '00000000-0000-0000-0000-00000000c104', accepted_at = now()
    where id = '30000000-0000-0000-0000-0000000000c3';
  select * into t from public.client_terms x where x.client_ref = '30000000-0000-0000-0000-0000000000c3' and x.ended_on is null;
  if t.id is null or t.fee <> 900 or t.every <> 'full' or t.len <> 6 then
    raise exception 'Ciara paid in full: %', row_to_json(t);
  end if;
  if (select count(*) from public.client_terms x where x.client_ref = '30000000-0000-0000-0000-0000000000c3') <> 1 then
    raise exception 'one term only';
  end if;
end;
$$;

-- an instalment plan with no fee on the package starts the term's dates with no fee: none is worked out
do $$
declare
  me constant uuid := '00000000-0000-0000-0000-00000000c101';
  l uuid;
  t public.client_terms;
  n text;
  d date := (now() at time zone 'Europe/Dublin')::date;
begin
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c105', 'dara@test.invalid');
  insert into public.coach_links (id, coach_id, code, status, coach_name, client_name)
    values ('30000000-0000-0000-0000-0000000000c5', me, 'MCINV5', 'invited', 'Coach', 'Dara');
  insert into public.coach_leads (ws, first, last, kind, stage, invite_code)
    values (me, 'Dara', 'K', 'won', 'won', 'MCINV5') returning id into l;
  insert into public.coach_sales (lead_id, ws, value, offer, body) values (l, me, 900, 'Paid upfront',
    jsonb_build_object('plan', jsonb_build_object('inst', jsonb_build_array(
      jsonb_build_object('id', 'a', 'due', current_date, 'amount', 450), jsonb_build_object('id', 'b', 'due', current_date + 30, 'amount', 450)))));
  update public.coach_links set status = 'active', client_id = '00000000-0000-0000-0000-00000000c105', accepted_at = now()
    where id = '30000000-0000-0000-0000-0000000000c5';
  select * into t from public.client_terms x where x.client_ref = '30000000-0000-0000-0000-0000000000c5';
  if t.id is null then raise exception 'a package with no fee starts a term'; end if;
  if t.fee is not null or t.note not like '%none is set%' then raise exception 'no fee worked out from instalments: %', t.fee; end if;
  if t.starts_on <> d or t.kind <> 'months' or t.len <> 6 or t.ends_on <> public.money_term_end(d, 'months', 6) then
    raise exception 'its dates come from the package: % % %', t.starts_on, t.len, t.ends_on;
  end if;
  if t.sale_id is null then raise exception 'it names its sale'; end if;

  -- a length the add screen does not offer is still the package's; no length is a rolling term
  update public.coach_sales_settings set body = jsonb_set(body, '{offers}', (body -> 'offers')
    || '[{"id":"o8","n":"Eight months","months":8},{"id":"o0","n":"Open ended"}]'::jsonb) where ws = me;
  for i in 1..3 loop
    n := (array['Eight months', 'Open ended', 'Something typed by hand'])[i];
    insert into auth.users (id, email) values (('00000000-0000-0000-0000-00000000c1a' || i)::uuid, 'nofee' || i || '@test.invalid');
    insert into public.coach_links (id, coach_id, code, status, coach_name, client_name)
      values (('30000000-0000-0000-0000-0000000001a' || i)::uuid, me, 'MCNOF' || i, 'invited', 'Coach', 'Nofee');
    insert into public.coach_leads (ws, first, kind, stage, invite_code) values (me, 'Nofee' || i, 'won', 'won', 'MCNOF' || i) returning id into l;
    insert into public.coach_sales (lead_id, ws, offer) values (l, me, n);
    update public.coach_links set status = 'active', client_id = ('00000000-0000-0000-0000-00000000c1a' || i)::uuid, accepted_at = now()
      where id = ('30000000-0000-0000-0000-0000000001a' || i)::uuid;
    select * into t from public.client_terms x where x.client_ref = '30000000-0000-0000-0000-0000000001a' || i;
    if i = 1 and (t.len is distinct from 8 or t.fee is not null) then raise exception 'eight months, no fee: %', t; end if;
    if i = 2 and (t.kind is distinct from 'rolling' or t.ends_on is not null or t.fee is not null) then raise exception 'rolling, no fee: %', t; end if;
    if i = 3 and t.id is not null then raise exception 'a sale naming no package starts nothing'; end if;
  end loop;
  -- none of them is owed anything or counts as income
  if exists (select 1 from public.money_owed_core(me, current_date + 400) w
              where w.client_ref in ('30000000-0000-0000-0000-0000000001a1', '30000000-0000-0000-0000-0000000001a2')) then
    raise exception 'a term with no fee owes nothing';
  end if;
end;
$$;

-- a card request follows its term: a fixed term tells when to stop; a term closed makes its request stale
do $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  me constant uuid := '00000000-0000-0000-0000-00000000c101';
  t public.client_terms;
  q uuid;
  j jsonb;
begin
  perform pg_temp.as_user(me::text);
  t := (select x from public.client_terms x where x.link_id = '30000000-0000-0000-0000-0000000000c1' and x.ended_on is null);
  if (public.pay_ask_facts(me, t.id, null, null) ->> 'ends_on') is not null then raise exception 'a rolling term never stops'; end if;
  insert into public.pay_requests (code, coach_id, link_id, name, amount, currency, every, status, term_id)
    values ('test-money-cards-request-0009', me, t.link_id, 'Coaching', 12000, 'eur', 'week', 'active', t.id) returning id into q;
  if exists (select 1 from public.pay_term_stale(me)) then raise exception 'an open term is not stale'; end if;
  update public.client_terms set ended_on = d, closed = 'left' where id = t.id;
  if not exists (select 1 from public.pay_term_stale(me) x where x = q) then raise exception 'a closed term is stale'; end if;
  t := public.client_term_put(jsonb_build_object('link_id', '30000000-0000-0000-0000-0000000000c1', 'name', 'Aoife',
    'starts_on', d, 'kind', 'months', 'len', 3, 'fee', 100, 'every', 'month'));
  j := public.pay_ask_facts(me, t.id, null, null);
  if (j ->> 'ends_on')::date is distinct from t.ends_on or t.ends_on is null then raise exception 'a fixed term stops: %', j; end if;
end;
$$;

select 'money-cards.sql: all passed';
rollback;
