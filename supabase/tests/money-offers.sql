-- Money wave B4 (20270416100000_money_offers.sql): offers as one list. A term takes its offer from its won sale by
-- the sale's offer name, carries it through a fee change and a renewal, is set or cleared only with an id on the
-- owner's own list, and money_offers() gives the owner's list and nobody else's. Rolls everything back.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/money-offers.sql
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000f101', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000f102', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000f105', 'other@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('20000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000f101', '00000000-0000-0000-0000-00000000f102', 'MF1', 'active', 'Coach', 'Aoife', now() - interval '70 days');
insert into public.coach_sales_settings (ws, body) values
  ('00000000-0000-0000-0000-00000000f101', jsonb_build_object('offers', jsonb_build_array(
     jsonb_build_object('id', 'o12wk', 'n', '12 weeks of coaching', 'value', 1200),
     jsonb_build_object('id', 'omon', 'n', 'Monthly coaching', 'fee', 150),
     jsonb_build_object('n', 'no id, left out')))),
  ('00000000-0000-0000-0000-00000000f105', jsonb_build_object('offers', jsonb_build_array(
     jsonb_build_object('id', 'oxx', 'n', 'Not yours'))));

do $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  me constant uuid := '00000000-0000-0000-0000-00000000f101';
  lead_ uuid; sale_ uuid;
  t1 public.client_terms; t2 public.client_terms; th public.client_terms;
  j jsonb; ok boolean;
begin
  perform pg_temp.as_user(me::text);
  j := public.money_offers();
  if jsonb_array_length(j) <> 2 or j -> 0 ->> 'id' <> 'o12wk' or j -> 1 ->> 'n' <> 'Monthly coaching' then
    raise exception 'money_offers: %', j;
  end if;

  -- a won sale named in words takes the offer of that name
  insert into public.coach_leads (ws, first, link_id, kind, stage)
    values (me, 'Aoife', '20000000-0000-0000-0000-0000000000f1', 'won', 'won') returning id into lead_;
  insert into public.coach_sales (lead_id, ws, value, offer) values (lead_, me, 1200, ' 12 Weeks of Coaching ')
    returning id into sale_;
  t1 := public.client_term_put(jsonb_build_object('link_id', '20000000-0000-0000-0000-0000000000f1',
    'starts_on', d - 40, 'kind', 'months', 'len', 3, 'fee', 400, 'every', 'month', 'sale_id', sale_));
  if t1.offer_id is distinct from 'o12wk' then raise exception 'from the sale: %', t1.offer_id; end if;

  -- a fee changed: the next term carries the offer
  t2 := public.client_term_put(jsonb_build_object('id', t1.id, 'kind', 'months', 'len', 3,
    'starts_on', d - 40, 'fee', 450, 'every', 'month'));
  if t2.id = t1.id or t2.offer_id is distinct from 'o12wk' then raise exception 'carried on a new fee: %', t2.offer_id; end if;

  -- renewed: the next term carries it too
  update public.client_terms set starts_on = d - 30, ends_on = d - 1 where id = t2.id;
  perform public.client_term_outcome(t2.id, jsonb_build_object('outcome', 'renewed'));
  perform 1 from public.client_terms t where t.coach_id = me and t.ended_on is null and t.offer_id = 'o12wk';
  if not found then raise exception 'carried on a renewal'; end if;

  -- set by hand on a client kept by hand; a name not on the list, or another coach's id, is refused
  th := public.client_term_put(jsonb_build_object('client_ref', 'h:k1', 'kind', 'rolling', 'fee', 150, 'every', 'month'));
  if th.offer_id is not null then raise exception 'a term with nothing to go by names no offer'; end if;
  th := public.client_term_offer(th.id, 'omon');
  if th.offer_id <> 'omon' then raise exception 'set'; end if;
  ok := false;
  begin perform public.client_term_offer(th.id, 'oxx'); exception when others then ok := true; end;
  if not ok then raise exception 'another coach''s offer was taken'; end if;
  th := public.client_term_offer(th.id, '');
  if th.offer_id is not null then raise exception 'cleared'; end if;

  -- another coach sees only their own list and cannot touch this term
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f105');
  j := public.money_offers();
  if jsonb_array_length(j) <> 1 or j -> 0 ->> 'id' <> 'oxx' then raise exception 'other list: %', j; end if;
  ok := false;
  begin perform public.client_term_offer(th.id, 'oxx'); exception when others then ok := true; end;
  if not ok then raise exception 'another coach changed the term'; end if;
end $$;

-- nobody signed in gets nothing
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{"role":"anon"}', true) \gset
do $$ begin
  if jsonb_array_length(public.money_offers()) <> 0 then raise exception 'anon list'; end if;
end $$;

rollback;
\echo 'money-offers.sql: all passed'
