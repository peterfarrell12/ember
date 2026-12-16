-- Sales, round 3: the close, the cash and the hand-over. A call's notes and result, what each result does to
-- the lead, the sale and its plan, payments typed in and what is still owed, who may see or write money, the
-- hand-over the client's coach reads, and leads handed from one person to another.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-close.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.refused(q text, why text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm like '%' || why || '%';
end;
$$;
-- a call that has already been, written as the database's own (booking refuses a time gone by)
create function pg_temp.past_call(p_lead uuid, p_ws uuid, p_closer uuid) returns uuid language sql as $$
  insert into public.coach_calls (lead_id, ws, type, starts_at, mins, closer, body)
    values (p_lead, p_ws, 'intro', now() - interval '2 hours', 30, p_closer, '{"n":"Intro call"}')
    returning id;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000007a1', 'owner@close.invalid'),
  ('00000000-0000-0000-0000-0000000007a2', 'setter@close.invalid'),
  ('00000000-0000-0000-0000-0000000007a3', 'closer@close.invalid'),
  ('00000000-0000-0000-0000-0000000007a4', 'client@close.invalid'),
  ('00000000-0000-0000-0000-0000000007a5', 'stranger@close.invalid');
-- a seat in the workspace: the Sales table while it exists, the team's roles once the Team area has replaced it
create function pg_temp.seat(p_ws uuid, p_user uuid, p_code text, p_name text, p_setter boolean, p_closer boolean)
returns void language plpgsql as $$
declare
  t uuid;
begin
  if to_regclass('public.coach_sales_seats') is not null then
    execute 'insert into public.coach_sales_seats (ws, user_id, code, name, setter, closer, status, joined_at)
             values ($1, $2, $3, $4, $5, $6, ''active'', now())'
      using p_ws, p_user, p_code, p_name, p_setter, p_closer;
    return;
  end if;
  execute 'select id from public.coach_teams where owner_id = $1' into t using p_ws;
  if t is null then
    execute 'insert into public.coach_teams (owner_id, name, owner_name) values ($1, ''Sales test'', ''Owner'') returning id'
      into t using p_ws;
  end if;
  execute 'insert into public.coach_team_members (team_id, coach_id, code, name, roles, status, joined_at)
           values ($1, $2, $3, $4, $5, ''active'', now())'
    using t, p_user, rpad(p_code, 8, '0'), p_name,
      array_remove(array[case when p_setter then 'setter' end, case when p_closer then 'closer' end], null);
end;
$$;
select pg_temp.seat('00000000-0000-0000-0000-0000000007a1', '00000000-0000-0000-0000-0000000007a2', 'SCL1', 'Sam Setter', true, false);
select pg_temp.seat('00000000-0000-0000-0000-0000000007a1', '00000000-0000-0000-0000-0000000007a3', 'SCL2', 'Cara Closer', false, true);

do $$
declare
  u_owner constant text := '00000000-0000-0000-0000-0000000007a1';
  u_setter constant text := '00000000-0000-0000-0000-0000000007a2';
  u_closer constant text := '00000000-0000-0000-0000-0000000007a3';
  u_client constant text := '00000000-0000-0000-0000-0000000007a4';
  u_stranger constant text := '00000000-0000-0000-0000-0000000007a5';
  r jsonb;
  a uuid;
  b uuid;
  d uuid;
  e uuid;
  c1 uuid;
  c2 uuid;
  c3 uuid;
  c4 uuid;
  s jsonb;
  sale uuid;
  pay uuid;
  link_ uuid;
  n integer;
  today_ date := current_date;
begin
  perform pg_temp.as_user(u_owner);
  perform public.sales_settings_save(jsonb_build_object('cur', 'EUR', 'qual', jsonb_build_array(
    jsonb_build_object('id', 'goal', 'q', 'What do you want from coaching?', 'k', 'text'))));
  a := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Aoife","last":"Byrne","email":"aoife@close.invalid"}') ->> 'id')::uuid;
  b := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Brian","email":"brian@close.invalid"}') ->> 'id')::uuid;
  d := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Dara","email":"dara@close.invalid"}') ->> 'id')::uuid;
  e := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Emer","email":"emer@close.invalid"}') ->> 'id')::uuid;
  perform public.sales_lead_assign(a, u_setter::uuid, u_closer::uuid);
  perform public.sales_lead_assign(b, u_setter::uuid, u_closer::uuid);
  perform public.sales_lead_assign(d, u_setter::uuid, null);
  perform public.sales_lead_assign(e, u_owner::uuid, u_closer::uuid); -- the owner sets this one, so it is in no setter's pool
  reset role;
  c1 := pg_temp.past_call(a, u_owner::uuid, u_closer::uuid);
  c2 := pg_temp.past_call(b, u_owner::uuid, u_closer::uuid);
  c3 := pg_temp.past_call(d, u_owner::uuid, null);
  c4 := pg_temp.past_call(e, u_owner::uuid, u_closer::uuid);
  update public.coach_leads set stage = 'booked', kind = 'booked', qual = '{"goal":"Lose a stone"}' where id in (a, b, d, e);

  -- ---- the call screen: notes and objections ----
  perform pg_temp.as_user(u_closer);
  perform public.sales_call_note(c1, '{"notes":"Wants to start in January.","obj":["price","partner","price","NOT OK","x"]}');
  r := public.sales_call_get(c1);
  if r ->> 'notes' <> 'Wants to start in January.' then raise exception 'the notes were not kept: %', r; end if;
  if jsonb_array_length(r -> 'obj') <> 2 then raise exception 'objections are words from the list, once each: %', r -> 'obj'; end if;
  -- a recording's link: https only, and a save that does not name it leaves it as it was
  if r ->> 'rec' <> '' then raise exception 'a recording link from nowhere'; end if;
  perform public.sales_call_note(c1, '{"notes":"Wants to start in January.","obj":["price","partner"],"rec":"https://www.loom.com/share/abc"}');
  perform public.sales_call_note(c1, '{"notes":"Wants to start in January.","obj":["price","partner"]}');
  if public.sales_call_get(c1) ->> 'rec' <> 'https://www.loom.com/share/abc' then raise exception 'the recording link was lost'; end if;
  perform public.sales_call_note(c1, '{"notes":"Wants to start in January.","obj":["price","partner"],"rec":"javascript:alert(1)"}');
  if public.sales_call_get(c1) ->> 'rec' <> '' then raise exception 'a link that is not https was kept'; end if;
  -- the tick about a recording: kept once with its day and the version of the words, and only a sound version
  if (select body ? 'recok' from public.coach_calls where id = c1) then raise exception 'a tick from nowhere'; end if;
  perform public.sales_call_note(c1, '{"notes":"Wants to start in January.","obj":["price","partner"],"recok":"NOT A VERSION"}');
  if (select body ? 'recok' from public.coach_calls where id = c1) then raise exception 'a bad version was kept'; end if;
  perform public.sales_call_note(c1, '{"notes":"Wants to start in January.","obj":["price","partner"],"recok":"rec-1"}');
  perform public.sales_call_note(c1, '{"notes":"Wants to start in January.","obj":["price","partner"]}');
  if (select body #>> '{recok,v}' from public.coach_calls where id = c1) is distinct from 'rec-1'
     or (select body #>> '{recok,at}' from public.coach_calls where id = c1) is null then
    raise exception 'the tick about the recording was not kept'; end if;
  perform pg_temp.as_user(u_stranger);
  if not pg_temp.refused(format('select public.sales_call_get(%L)', c1), 'not_found') then
    raise exception 'a stranger read a call'; end if;
  if not pg_temp.refused(format('select public.sales_call_note(%L, ''{}'')', c1), 'not_found') then
    raise exception 'a stranger wrote on a call'; end if;
  -- a setter sees only their own leads' calls
  perform pg_temp.as_user(u_setter);
  if not pg_temp.refused(format('select public.sales_call_get(%L)', c4), 'not_found') then
    raise exception 'a setter read a call of a lead that is not theirs'; end if;

  -- ---- the result ----
  if not pg_temp.refused(format('select public.sales_call_close(%L, ''{"result":"won"}'')', c1), 'not_allowed') then
    raise exception 'a setter closed a sale'; end if;
  perform pg_temp.as_user(u_closer);
  if not pg_temp.refused(format('select public.sales_call_close(%L, ''{"result":"maybe"}'')', c1), 'bad_result') then
    raise exception 'a result outside the list was taken'; end if;
  if not pg_temp.refused(format('select public.sales_call_close(%L, ''{"result":"lost"}'')', c2), 'no_reason') then
    raise exception 'lost without a reason was taken'; end if;
  r := public.sales_call_close(c1, '{"result":"won","value":"1800","offer":"12 week coaching"}');
  sale := (r ->> 'sale')::uuid;
  reset role;
  if sale is null then raise exception 'won wrote no sale'; end if;
  if (select outcome from public.coach_calls where id = c1) <> 'showed' or (select result from public.coach_calls where id = c1) <> 'won' then
    raise exception 'the call does not say showed and won'; end if;
  if (select kind from public.coach_leads where id = a) <> 'won' then raise exception 'the lead is not in Won'; end if;
  if (select call_id from public.coach_sales where id = sale) <> c1 or (select closer from public.coach_sales where id = sale) <> u_closer::uuid
     or (select value from public.coach_sales where id = sale) <> 1800 then
    raise exception 'the sale does not name its call, its closer and its value'; end if;
  if not exists (select 1 from public.coach_lead_events x where x.lead_id = a and x.kind = 'call_result'
                   and x.body ->> 'result' = 'won' and jsonb_array_length(x.body -> 'obj') = 2) then
    raise exception 'the timeline does not say how the call ended'; end if;
  -- said twice, there is still one sale
  perform pg_temp.as_user(u_closer);
  perform public.sales_call_close(c1, '{"result":"won"}');
  reset role;
  if (select count(*) from public.coach_sales where lead_id = a and void_at is null) <> 1 then
    raise exception 'won twice made two sales'; end if;

  -- a follow-up: the lead stays where showing put them, with a task on the day given
  perform pg_temp.as_user(u_closer);
  perform public.sales_call_close(c2, jsonb_build_object('result', 'follow_up', 'due', (today_ + 3)::text, 'note', 'Send the plan and ring back'));
  reset role;
  if (select kind from public.coach_leads where id = b) <> 'showed' then raise exception 'a follow-up moved the lead'; end if;
  if not exists (select 1 from public.coach_lead_tasks t where t.lead_id = b and t.done_at is null
                   and t.due = today_ + 3 and t.what = 'Send the plan and ring back' and t.who = u_closer::uuid) then
    raise exception 'the follow-up was not set'; end if;
  -- not a fit: Lost, with that reason
  perform pg_temp.as_user(u_setter);
  perform public.sales_call_close(c3, '{"result":"not_fit"}');
  reset role;
  if (select kind from public.coach_leads where id = d) <> 'lost' or (select lost_reason from public.coach_leads where id = d) <> 'fit' then
    raise exception 'not a fit did not lose the lead with its reason'; end if;
  -- a no show cannot be given a result
  perform pg_temp.as_user(u_closer);
  perform public.sales_call_outcome(c4, 'no_show');
  if not pg_temp.refused(format('select public.sales_call_close(%L, ''{"result":"offer"}'')', c4), 'no_show') then
    raise exception 'a no show was given a result'; end if;

  -- ---- the sale: a seat sees no amount until the owner says ----
  s := public.sales_sale(a);
  if s ? 'value' or s ? 'pays' or (s ->> 'money')::boolean then raise exception 'a closer saw money with the switch off: %', s; end if;
  if s ->> 'offer' <> '12 week coaching' then raise exception 'the offer is not on the sale'; end if;
  -- the agreement's two ticks are the team's own note, with the day each was ticked and no amount near them
  s := public.sales_sale_save(a, '{"agr":{"sent":true}}');
  if s #>> '{agr,sent}' <> current_date::text or s -> 'agr' ? 'signed' or s ? 'value' then
    raise exception 'agreement sent was not kept as a day: %', s; end if;
  s := public.sales_sale_save(a, '{"agr":{"sent":true,"signed":true}}');
  if s #>> '{agr,signed}' <> current_date::text or s #>> '{agr,sent}' <> current_date::text then
    raise exception 'agreement signed was not kept: %', s; end if;
  s := public.sales_sale_save(a, '{"agr":{"sent":true,"signed":false}}');
  if s -> 'agr' ? 'signed' then raise exception 'a tick taken off stayed on'; end if;
  s := public.sales_sale_save(a, '{"note":"Vegetarian. Trains at 6am. Wedding in June.","value":"5","plan":{"dep":{"amount":"1","due":"2027-01-01"}}}');
  reset role;
  if (select value from public.coach_sales where id = sale) <> 1800 or (select body -> 'plan' from public.coach_sales where id = sale) is not null then
    raise exception 'a closer without the switch changed an amount'; end if;
  if (select body ->> 'note' from public.coach_sales where id = sale) not like 'Vegetarian%' then
    raise exception 'the hand-over note was not kept'; end if;
  perform pg_temp.as_user(u_closer);
  if not pg_temp.refused(format('select public.sales_pay_put(%L, ''{"amount":"100","on":"%s"}'')', sale, today_), 'not_allowed') then
    raise exception 'a closer typed a payment with the switch off'; end if;
  if public.sales_owed(u_owner::uuid) <> '[]'::jsonb then raise exception 'what is owed was shown with the switch off'; end if;
  perform pg_temp.as_user(u_setter);
  if not pg_temp.refused(format('select public.sales_sale_save(%L, ''{"note":"x"}'')', a), 'not_allowed') then
    raise exception 'a setter wrote a sale'; end if;
  if not pg_temp.refused(format('select public.sales_sale_save(%L, ''{"note":"x"}'')', b), 'not_allowed') then
    raise exception 'a setter wrote a sale that does not exist'; end if;
  perform pg_temp.as_user(u_owner);
  if not pg_temp.refused(format('select public.sales_sale_save(%L, ''{"note":"x"}'')', b), 'no_sale') then
    raise exception 'a sale was written for a lead not won'; end if;

  -- ---- the plan and the payments ----
  s := public.sales_sale_save(a, jsonb_build_object('value', '1800', 'plan', jsonb_build_object(
    'dep', jsonb_build_object('amount', '300', 'due', (today_ - 10)::text),
    'inst', jsonb_build_array(
      jsonb_build_object('id', 'i1', 'due', (today_ - 5)::text, 'amount', '500'),
      jsonb_build_object('id', 'i2', 'due', (today_ + 25)::text, 'amount', '500'),
      jsonb_build_object('id', 'i1', 'due', (today_ + 30)::text, 'amount', '500'),
      jsonb_build_object('id', 'bad id', 'due', (today_ + 30)::text, 'amount', '500'),
      jsonb_build_object('id', 'i4', 'due', 'soon', 'amount', '500'),
      jsonb_build_object('id', 'i5', 'due', (today_ + 55)::text, 'amount', '-5'),
      jsonb_build_object('id', 'i3', 'due', (today_ + 55)::text, 'amount', '500')))));
  if (s ->> 'value')::numeric <> 1800 or jsonb_array_length(s #> '{plan,inst}') <> 3 or (s #>> '{plan,dep,amount}')::numeric <> 300 then
    raise exception 'the plan was not kept clean: %', s -> 'plan'; end if;
  if not pg_temp.refused(format('select public.sales_pay_put(%L, ''{"amount":"0","on":"%s"}'')', sale, today_), 'bad_amount') then
    raise exception 'a payment of nothing was taken'; end if;
  if not pg_temp.refused(format('select public.sales_pay_put(%L, ''{"amount":"50","on":"2010-01-01"}'')', sale), 'bad_day') then
    raise exception 'a payment from long ago was taken'; end if;
  s := public.sales_pay_put(sale, jsonb_build_object('amount', '300', 'on', (today_ - 9)::text, 'how', 'bank', 'ref', 'dep'));
  s := public.sales_pay_put(sale, jsonb_build_object('amount', '200', 'on', (today_ - 4)::text, 'how', 'card', 'ref', 'i1'));
  s := public.sales_pay_put(sale, jsonb_build_object('amount', '50', 'on', (today_ - 1)::text, 'ref', 'nope'));
  if jsonb_array_length(s -> 'pays') <> 3 then raise exception 'three payments were not kept'; end if;
  if (s #>> '{pays,2,ref}') <> '' then raise exception 'a payment named a part the plan does not have'; end if;
  reset role;
  if (select count(*) from public.coach_sale_payments p where p.sale_id = sale and p.kind = 'sale' and p.src = 'typed'
        and p.currency = 'EUR' and p.ws = u_owner::uuid) <> 3 then
    raise exception 'the payments are not rows of the one table, of kind sale'; end if;
  perform pg_temp.as_user(u_owner);
  r := public.sales_owed(u_owner::uuid);
  -- the deposit is covered; i1 has 200 of 500; i2 and i3 nothing
  if jsonb_array_length(r) <> 3 or r #>> '{0,ref}' <> 'i1' or (r #>> '{0,paid}')::numeric <> 200
     or r #>> '{0,name}' <> 'Aoife Byrne' then
    raise exception 'what is owed is wrong: %', r; end if;
  -- the figures count what came in, by the day it was paid
  r := public.sales_figures(u_owner::uuid, today_ - 30, today_, '');
  if (r #>> '{rows,0,collected}')::numeric <> 550 or (r #>> '{rows,0,contracted}')::numeric <> 1800 then
    raise exception 'the figures do not count the payments: %', r; end if;
  -- a refund, then one payment changed and one taken back
  s := public.sales_pay_put(sale, jsonb_build_object('amount', '-50', 'on', today_::text, 'note', 'Refund of the extra'));
  pay := (select (x ->> 'id')::uuid from jsonb_array_elements(s -> 'pays') x where x ->> 'ref' = 'i1');
  s := public.sales_pay_put(sale, jsonb_build_object('id', pay, 'amount', '500', 'on', (today_ - 4)::text, 'ref', 'i1'));
  r := public.sales_owed(u_owner::uuid);
  if jsonb_array_length(r) <> 2 then raise exception 'a part paid in full is still owed: %', r; end if;
  s := public.sales_pay_drop(pay);
  if jsonb_array_length(s -> 'pays') <> 3 then raise exception 'a payment was not taken back'; end if;
  -- with the switch on, the closer sees and writes money; the setter still writes none
  perform public.sales_settings_save(jsonb_build_object('cur', 'EUR', 'seatMoney', true, 'qual', jsonb_build_array(
    jsonb_build_object('id', 'goal', 'q', 'What do you want from coaching?', 'k', 'text'))));
  perform pg_temp.as_user(u_closer);
  s := public.sales_sale(a);
  if (s ->> 'value')::numeric <> 1800 then raise exception 'the closer does not see money with the switch on'; end if;
  s := public.sales_pay_put(sale, jsonb_build_object('amount', '500', 'on', today_::text, 'ref', 'i1'));
  perform pg_temp.as_user(u_setter);
  if not pg_temp.refused(format('select public.sales_pay_put(%L, ''{"amount":"10","on":"%s"}'')', sale, today_), 'not_allowed') then
    raise exception 'a setter typed a payment'; end if;
  perform pg_temp.as_user(u_stranger);
  if not pg_temp.refused(format('select public.sales_sale(%L)', a), 'not_found') then raise exception 'a stranger read a sale'; end if;
  if not pg_temp.refused(format('select public.sales_owed(%L)', u_owner), 'not_allowed') then raise exception 'a stranger read what is owed'; end if;

  -- moved back out of Won, the sale is set aside and owes nothing
  perform pg_temp.as_user(u_owner);
  perform public.sales_lead_move(a, 'showed');
  if public.sales_sale(a) is not null then raise exception 'a sale set aside is still the lead''s sale'; end if;
  if public.sales_owed(u_owner::uuid) <> '[]'::jsonb then raise exception 'a sale set aside still owes'; end if;
  reset role;
  update public.coach_sales set void_at = null where id = sale;
  update public.coach_leads set stage = 'won', kind = 'won' where id = a;

  -- ---- the hand-over ----
  insert into public.coach_links (coach_id, client_id, code, status, share, coach_name)
    values (u_owner::uuid, u_client::uuid, 'CLOSE1', 'active', '{}', 'Coach') returning id into link_;
  update public.coach_leads set link_id = link_ where id = a;
  insert into public.coach_lead_forms (lead_id, ws, form, key_hash, answered_at, answers)
    values (a, u_owner::uuid, '{"title":"Application","secs":[{"qs":[{"id":"q1","q":"Why now?","k":"text"}]}]}', 'hash-close-1', now(), '{"q1":"A wedding"}');
  perform pg_temp.as_user(u_owner);
  r := public.sales_handover(link_);
  if r ->> 'note' not like 'Vegetarian%' or r ->> 'offer' <> '12 week coaching' or r #>> '{qual,goal}' <> 'Lose a stone'
     or r #>> '{forms,0,answers,q1}' <> 'A wedding' or r #>> '{qs,0,q}' is null then
    raise exception 'the hand-over is not whole: %', r; end if;
  if r::text ~ '1800|"value"|"pays"|"plan"|January' then raise exception 'the hand-over carries money or the sales notes: %', r; end if;
  -- only the client's own coach reads it; the client and a seat do not
  perform pg_temp.as_user(u_client);
  if not pg_temp.refused(format('select public.sales_handover(%L)', link_), 'not_found') then raise exception 'the client read the hand-over'; end if;
  perform pg_temp.as_user(u_closer);
  if not pg_temp.refused(format('select public.sales_handover(%L)', link_), 'not_found') then raise exception 'a seat read the hand-over'; end if;

  -- ---- handing leads on ----
  perform pg_temp.as_user(u_closer);
  if not pg_temp.refused(format('select public.sales_leads_hand_on(%L, %L, %L)', u_owner, u_setter, u_closer), 'not_allowed') then
    raise exception 'a seat handed leads on'; end if;
  perform pg_temp.as_user(u_owner);
  if not pg_temp.refused(format('select public.sales_leads_hand_on(%L, %L, %L)', u_owner, u_setter, u_stranger), 'not_in_team') then
    raise exception 'leads were handed to a stranger'; end if;
  -- the setter's open lead (b) goes to the closer, who is no setter: the owner sets it; won (a) and lost (d) stay
  n := public.sales_leads_hand_on(u_owner::uuid, u_setter::uuid, u_closer::uuid);
  reset role;
  if n <> 1 then raise exception 'one open lead should have changed hands, not %', n; end if;
  if (select setter from public.coach_leads where id = b) <> u_owner::uuid then raise exception 'the lead went to someone who is no setter'; end if;
  if (select setter from public.coach_leads where id = a) <> u_setter::uuid or (select setter from public.coach_leads where id = d) <> u_setter::uuid then
    raise exception 'a won or lost lead changed hands'; end if;
  if not exists (select 1 from public.coach_lead_events x where x.lead_id = b and x.kind = 'owner' and (x.body ->> 'handed')::boolean) then
    raise exception 'the timeline does not say the lead was handed on'; end if;
  -- the closer's leads go back to nobody, their follow-ups to the owner
  perform pg_temp.as_user(u_owner);
  n := public.sales_leads_hand_on(u_owner::uuid, u_closer::uuid, null);
  reset role;
  if n <> 2 then raise exception 'the closer''s two open leads should have changed hands, not %', n; end if;
  if (select closer from public.coach_leads where id = b) is not null or (select closer from public.coach_leads where id = e) is not null then
    raise exception 'the closer still holds a lead'; end if;
  if exists (select 1 from public.coach_lead_tasks t where t.ws = u_owner::uuid and t.who = u_closer::uuid and t.done_at is null) then
    raise exception 'the closer still holds a follow-up'; end if;

  -- nobody signed out can run any of it
  if has_function_privilege('anon', 'public.sales_sale(uuid)', 'execute')
     or has_function_privilege('anon', 'public.sales_handover(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.sales_has_role(uuid, uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'public.sales_sale_json(public.coach_sales)', 'execute') then
    raise exception 'a function is open to someone it should not be'; end if;
end;
$$;

select 'all checks passed' as result;
rollback;
