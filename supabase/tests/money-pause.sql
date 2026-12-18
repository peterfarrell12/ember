-- Money wave B7 (20270418100000_money_pause.sql): a pause moves the term. Pausing the fee closes the term today as
-- 'paused' (no new fee falls due, recurring income leaves it out, nobody counted as lost); starting again opens the
-- next term from today with the same fee, offer and sale, and with p_move a fixed term's end moves by the days
-- away. A fee paid in full is never paused, another coach cannot touch it, and a coaching ended while paused is a
-- client who left. Rolls everything back.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/money-pause.sql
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
  ('00000000-0000-0000-0000-00000000f201', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000f202', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000f203', 'brian@test.invalid'),
  ('00000000-0000-0000-0000-00000000f205', 'other@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('20000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000f201', '00000000-0000-0000-0000-00000000f202', 'MP1', 'active', 'Coach', 'Aoife', now() - interval '70 days'),
  ('20000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-00000000f201', '00000000-0000-0000-0000-00000000f203', 'MP2', 'active', 'Coach', 'Brian', now() - interval '70 days');

do $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
  me constant uuid := '00000000-0000-0000-0000-00000000f201';
  ta public.client_terms; tb public.client_terms; tp public.client_terms; tr public.client_terms; tf public.client_terms;
  v numeric; ok boolean; n int;
begin
  perform pg_temp.as_user(me::text);
  -- Brian: rolling, 100 a month from 40 days ago, paid once; one month (10 days ago) is owed
  tb := public.client_term_put(jsonb_build_object('link_id', '20000000-0000-0000-0000-0000000000f3', 'name', 'Brian',
    'starts_on', d - 40, 'kind', 'rolling', 'fee', 100, 'every', 'month'));
  perform public.money_pay_put(jsonb_build_object('term_id', tb.id, 'amount', 100, 'paid_on', d - 40));
  if pg_temp.fig('mrr', 'EUR', d, d) is distinct from 100 then raise exception 'mrr before'; end if;

  tp := public.client_term_pause(tb.id);
  if tp.closed <> 'paused' or tp.ended_on <> d then raise exception 'paused today: %', row_to_json(tp); end if;
  v := pg_temp.fig('mrr', 'EUR', d, d);
  if coalesce(v, 0) <> 0 then raise exception 'a paused fee is no recurring income: %', v; end if;
  v := pg_temp.fig('mrr_lost', 'EUR', d - 30, d);
  if coalesce(v, 0) <> 0 then raise exception 'a pause is not lost: %', v; end if;
  v := pg_temp.fig('outstanding', 'EUR', d, d);
  if v is distinct from 100 then raise exception 'what fell due before the pause is still owed: %', v; end if;
  ok := false;
  begin perform public.client_term_pause(tb.id); exception when others then ok := true; end;
  if not ok then raise exception 'paused twice'; end if;

  -- starting again: a new term from today, named as the next, not counted as new income
  tr := public.client_term_resume(tb.id, true);
  if tr.starts_on <> d or tr.fee <> 100 or tr.kind <> 'rolling' or tr.ends_on is not null then raise exception 'resumed: %', row_to_json(tr); end if;
  if (select next_id from public.client_terms where id = tb.id) <> tr.id then raise exception 'next_id'; end if;
  if pg_temp.fig('mrr', 'EUR', d, d) is distinct from 100 then raise exception 'mrr back'; end if;
  v := pg_temp.fig('mrr_new', 'EUR', d - 30, d);
  if coalesce(v, 0) <> 0 then raise exception 'starting again is not new income: %', v; end if;
  ok := false;
  begin perform public.client_term_resume(tb.id, false); exception when others then ok := true; end;
  if not ok then raise exception 'resumed twice'; end if;

  -- Aoife: three months at 400 a month from 40 days ago, offer and all; paused ten days ago, the end moves by ten
  ta := public.client_term_put(jsonb_build_object('link_id', '20000000-0000-0000-0000-0000000000f2', 'name', 'Aoife',
    'starts_on', d - 40, 'kind', 'months', 'len', 3, 'fee', 400, 'every', 'month'));
  update public.client_terms set offer_id = 'o12wk' where id = ta.id;
  tp := public.client_term_pause(ta.id);
  update public.client_terms set ended_on = d - 10 where id = ta.id;
  tr := public.client_term_resume(ta.id, true);
  if tr.ends_on <> ta.ends_on + 10 then raise exception 'moved by ten: % vs %', tr.ends_on, ta.ends_on; end if;
  if tr.offer_id is distinct from 'o12wk' or tr.len <> 3 then raise exception 'carried: %', row_to_json(tr); end if;
  -- the same without moving keeps the end
  tp := public.client_term_pause(tr.id);
  update public.client_terms set ended_on = greatest(d - 5, starts_on) where id = tr.id;
  tf := public.client_term_resume(tr.id, false);
  if tf.ends_on <> tr.ends_on then raise exception 'end kept: % vs %', tf.ends_on, tr.ends_on; end if;

  -- a fee paid in full is never paused
  delete from public.client_terms where client_ref = 'h:full';
  tp := public.client_term_put(jsonb_build_object('client_ref', 'h:full', 'name', 'Cara', 'starts_on', d - 10,
    'kind', 'weeks', 'len', 12, 'fee', 900, 'every', 'full'));
  ok := false;
  begin perform public.client_term_pause(tp.id); exception when others then ok := true; end;
  if not ok then raise exception 'paid in full was paused'; end if;

  -- another coach cannot pause or start it again
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000f205');
  ok := false;
  begin perform public.client_term_pause(tf.id); exception when others then ok := true; end;
  if not ok then raise exception 'another coach paused it'; end if;

  -- Brian paused again, then the coaching ends: he left, on the day the fee stopped
  perform pg_temp.as_user(me::text);
  tp := public.client_term_pause((select id from public.client_terms where client_ref = '20000000-0000-0000-0000-0000000000f3' and ended_on is null));
  update public.coach_links set status = 'ended' where id = '20000000-0000-0000-0000-0000000000f3';
  select count(*) into n from public.client_terms
    where client_ref = '20000000-0000-0000-0000-0000000000f3' and closed = 'left' and ended_on = d;
  if n <> 1 then raise exception 'paused then ended is left: %', n; end if;
  if not public.client_term_left('20000000-0000-0000-0000-0000000000f3', 'time', null) then raise exception 'why left'; end if;
end $$;

-- anon may not call either
reset role;
select set_config('request.jwt.claim.sub', '', true) as a, set_config('request.jwt.claims', '', true) as b \gset
do $$
begin
  begin
    perform public.client_term_pause(gen_random_uuid());
    raise exception 'anon paused';
  exception when insufficient_privilege then null; when others then
    if sqlerrm = 'anon paused' then raise; end if;
  end;
end $$;

rollback;
