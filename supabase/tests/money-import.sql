-- Money wave B5 (20270220100000_money_import.sql): past payments brought in from a file. Each row becomes a typed
-- fee filed to the client's term on its day; the same rows sent twice add nothing; another coach's client, a day
-- ahead, a nought or a key not made by the app is refused and counted as bad. Rolls everything back.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/money-import.sql
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000f201', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000f202', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000f205', 'other@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('20000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000f201', '00000000-0000-0000-0000-00000000f202', 'MI1', 'active', 'Coach', 'Aoife', now() - interval '90 days');

do $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  me constant uuid := '00000000-0000-0000-0000-00000000f201';
  t public.client_terms;
  rows_ jsonb; j jsonb; n integer;
begin
  perform pg_temp.as_user(me::text);
  t := public.client_term_put(jsonb_build_object('link_id', '20000000-0000-0000-0000-0000000000f2',
    'starts_on', d - 60, 'kind', 'rolling', 'fee', 100, 'every', 'month'));
  rows_ := jsonb_build_array(
    jsonb_build_object('key', 'imp:00000000000000a1', 'paid_on', d - 30, 'amount', 100, 'currency', 'EUR', 'client_ref', '20000000-0000-0000-0000-0000000000f2'),
    jsonb_build_object('key', 'imp:00000000000000a2', 'paid_on', d - 90, 'amount', 80, 'currency', 'EUR', 'client_ref', '20000000-0000-0000-0000-0000000000f2'),
    jsonb_build_object('key', 'imp:00000000000000a3', 'paid_on', d - 5, 'amount', 60, 'currency', 'EUR', 'client_ref', 'h:k1'),
    jsonb_build_object('key', 'imp:00000000000000a4', 'paid_on', d + 1, 'amount', 60, 'client_ref', 'h:k1'),
    jsonb_build_object('key', 'imp:00000000000000a5', 'paid_on', d - 1, 'amount', 0, 'client_ref', 'h:k1'),
    jsonb_build_object('key', 'bad', 'paid_on', d - 1, 'amount', 10, 'client_ref', 'h:k1'),
    jsonb_build_object('key', 'imp:00000000000000a6', 'paid_on', 'soon', 'amount', 10, 'client_ref', 'h:k1'),
    jsonb_build_object('key', 'imp:00000000000000a7', 'paid_on', d - 1, 'amount', 10, 'client_ref', '20000000-0000-0000-0000-0000000000ff'));
  j := public.money_pays_import(rows_);
  if j <> '{"added": 3, "had": 0, "bad": 5}'::jsonb then raise exception 'first: %', j; end if;

  -- filed to the term on its day, and nothing before the term started
  select count(*) into n from public.coach_sale_payments p
    where p.ws = me and p.ref = 'imp:00000000000000a1' and p.term_id = t.id and p.how = 'import' and p.kind = 'fee';
  if n <> 1 then raise exception 'filed to the term'; end if;
  select count(*) into n from public.coach_sale_payments p where p.ws = me and p.ref = 'imp:00000000000000a2' and p.term_id is null;
  if n <> 1 then raise exception 'before the term: no term'; end if;

  -- the same file again adds nothing
  j := public.money_pays_import(rows_);
  if j <> '{"added": 0, "had": 3, "bad": 5}'::jsonb then raise exception 'second: %', j; end if;
  select count(*) into n from public.coach_sale_payments p where p.ws = me;
  if n <> 3 then raise exception 'rows: %', n; end if;

  -- what is owed counts the imported fee
  select coalesce(sum((o ->> 'left')::numeric), 0) into n from jsonb_array_elements(public.money_owed()) o
    where o ->> 'k' = 'fee';
  if n <> 100 then raise exception 'two months owed less the 100 brought in: %', n; end if;

  -- another coach adds nothing to this coach's client
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f205');
  j := public.money_pays_import(jsonb_build_array(jsonb_build_object('key', 'imp:00000000000000b1', 'paid_on', d - 3,
    'amount', 10, 'client_ref', '20000000-0000-0000-0000-0000000000f2')));
  if (j ->> 'added')::int <> 0 then raise exception 'another coach'; end if;
end $$;

rollback;
\echo 'money-import.sql: all passed'
