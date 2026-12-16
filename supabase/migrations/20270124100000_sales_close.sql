-- Sales, round 3: the close, the cash and the hand-over ("Sales area: the build plan", approved by the owner
-- on 15 December 2026).
--
-- No new table. A call keeps its notes and the objections heard in its body; a sale keeps its payment plan
-- (a deposit and instalments) and the hand-over note in its body; a payment typed in is a row of
-- coach_sale_payments, the one table of typed payments, of kind 'sale'.
--
-- The rules that hold:
--   * Money here is the team's own record of what was agreed and what came in. Ember takes no payment in
--     Sales. Someone in a seat reads and writes an amount only when the owner switched that on (sales_money),
--     and a setter never writes a sale.
--   * An instalment is paid by the payments that name it (ref): nothing is marked paid by hand.
--   * The hand-over is what the person who coaches the client may read once the lead has joined: the offer's
--     name, the note written for them and the answers the lead gave. Never an amount, never the sales notes.
--   * Leads are handed from one person to another by the owner only, and each lead's timeline says so.

-- ---------- helpers ----------
-- Is this person in the workspace with this role? The people live with the team once its tables are in; until
-- then they are the seats Sales began with. Asked by name so this file stands whichever is there.
create function public.sales_has_role(p_ws uuid, p_user uuid, p_role text) returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
declare
  ok boolean := false;
begin
  if p_user is null or p_ws is null then return false; end if;
  if p_user = p_ws then return true; end if;
  if to_regprocedure('public.team_roles(uuid, uuid)') is not null then
    execute 'select $3 = any(public.team_roles($1, $2))' into ok using p_ws, p_user, p_role;
  elsif to_regclass('public.coach_sales_seats') is not null then
    execute format('select exists (select 1 from public.coach_sales_seats s where s.ws = $1 and s.user_id = $2
                      and s.status = ''active'' and s.%I)', p_role) into ok using p_ws, p_user;
  end if;
  return coalesce(ok, false);
end;
$$;
revoke all on function public.sales_has_role(uuid, uuid, text) from public, anon, authenticated;

create function public.sales_money_num(p text) returns numeric
  language sql immutable set search_path = ''
as $$
  select case when coalesce(p, '') ~ '^-?\d{1,7}(\.\d{1,2})?$' then p::numeric end;
$$;
revoke all on function public.sales_money_num(text) from public, anon, authenticated;

-- The plan of a sale as it is kept: a deposit and up to 36 instalments, each a day and an amount above zero.
create function public.sales_plan_clean(p jsonb) returns jsonb
  language plpgsql immutable set search_path = ''
as $$
declare
  out_ jsonb := '[]'::jsonb;
  x jsonb;
  dep jsonb;
  seen text[] := '{}';
  id_ text;
begin
  if jsonb_typeof(p) <> 'object' then return '{}'::jsonb; end if;
  if jsonb_typeof(p -> 'dep') = 'object' and public.sales_money_num(p #>> '{dep,amount}') > 0
     and coalesce(p #>> '{dep,due}', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    dep := jsonb_build_object('amount', public.sales_money_num(p #>> '{dep,amount}'), 'due', p #>> '{dep,due}');
  end if;
  if jsonb_typeof(p -> 'inst') = 'array' then
    for x in select * from jsonb_array_elements(p -> 'inst') limit 36 loop
      id_ := left(coalesce(x ->> 'id', ''), 12);
      continue when id_ !~ '^[a-z0-9]{2,12}$' or id_ = 'dep' or id_ = any(seen);
      continue when coalesce(x ->> 'due', '') !~ '^\d{4}-\d{2}-\d{2}$';
      continue when public.sales_money_num(x ->> 'amount') is null or public.sales_money_num(x ->> 'amount') <= 0;
      seen := seen || id_;
      out_ := out_ || jsonb_build_object('id', id_, 'due', x ->> 'due', 'amount', public.sales_money_num(x ->> 'amount'));
    end loop;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('dep', dep, 'inst', out_));
end;
$$;
revoke all on function public.sales_plan_clean(jsonb) from public, anon, authenticated;

-- ---------- the call screen ----------
-- one call with what was written on it, for someone who may see its lead
create function public.sales_call_get(p_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  l public.coach_leads;
begin
  select * into c from public.coach_calls x where x.id = p_id;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  return public.sales_call_json(c) || jsonb_build_object('notes', coalesce(c.body ->> 'notes', ''),
    'obj', coalesce(c.body -> 'obj', '[]'::jsonb), 'sale', (select s.id from public.coach_sales s
       where s.call_id = c.id and s.void_at is null limit 1));
end;
$$;

-- The notes of a call and the objections heard, saved as they are written. Objections are words from the
-- app's list, eight at most.
create function public.sales_call_note(p_id uuid, p jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  l public.coach_leads;
  obj jsonb;
begin
  select * into c from public.coach_calls x where x.id = p_id for update;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if c.cancelled_at is not null then raise exception 'closed'; end if;
  select coalesce(jsonb_agg(v), '[]'::jsonb) into obj
    from (select distinct left(v, 16) as v from jsonb_array_elements_text(
            case when jsonb_typeof(p -> 'obj') = 'array' then p -> 'obj' else '[]'::jsonb end) v
           where v ~ '^[a-z_]{2,16}$' limit 8) q;
  update public.coach_calls
     set body = body || jsonb_build_object('notes', left(coalesce(p ->> 'notes', ''), 6000), 'obj', obj)
   where id = c.id;
end;
$$;

-- How a call that happened ended. It says they showed if nobody has yet, keeps the result on the call, and
-- does what the result means for the lead:
--   won        the lead moves to Won and a sale is written, naming this call
--   offer      the lead moves to the offer stage where the workspace has one
--   follow_up  a follow-up is set for the day given (two days on when none is)
--   lost       the lead moves to Lost with the reason given
--   not_fit    the lead moves to Lost as not a fit
-- p: result, value, offer, why, note, due
create function public.sales_call_close(p_id uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.coach_calls;
  l public.coach_leads;
  role text;
  r_ text := coalesce(p ->> 'result', '');
  to_ text;
  due_ date := case when coalesce(p ->> 'due', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'due')::date end;
  sale_ uuid;
  zone text;
begin
  select * into c from public.coach_calls x where x.id = p_id for update;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if c.cancelled_at is not null then raise exception 'closed'; end if;
  if r_ not in ('won', 'offer', 'follow_up', 'lost', 'not_fit') then raise exception 'bad_result'; end if;
  if c.outcome = 'no_show' then raise exception 'no_show'; end if;
  role := public.sales_role(l.ws);
  if r_ = 'won' and role = 'setter' then raise exception 'not_allowed'; end if;
  if r_ = 'lost' and left(btrim(coalesce(p ->> 'why', '')), 24) = '' then raise exception 'no_reason'; end if;
  if c.outcome is null then perform public.sales_call_outcome(c.id, 'showed'); end if;
  update public.coach_calls set result = r_ where id = c.id;
  perform public.sales_event(l.id, l.ws, 'call_result', jsonb_strip_nulls(jsonb_build_object('call', c.id,
    'n', c.body ->> 'n', 'result', r_, 'obj', nullif(coalesce(c.body -> 'obj', '[]'::jsonb), '[]'::jsonb))));
  zone := public.sales_tz(public.sales_settings(l.ws) #>> '{calls,tz}');

  if r_ = 'won' then
    to_ := public.sales_stage_of(l.ws, 'won');
    perform public.sales_lead_move(l.id, to_, jsonb_strip_nulls(jsonb_build_object('value', p ->> 'value', 'offer', p ->> 'offer')));
    select s.id into sale_ from public.coach_sales s where s.lead_id = l.id and s.void_at is null
     order by s.won_at desc limit 1;
    update public.coach_sales set call_id = c.id, closer = coalesce(c.closer, closer), setter = coalesce(c.setter, setter)
     where id = sale_;
  elsif r_ = 'offer' then
    to_ := public.sales_stage_of(l.ws, 'offer');
    if to_ is not null then
      perform public.sales_lead_move(l.id, to_, jsonb_strip_nulls(jsonb_build_object('value', p ->> 'value')));
    elsif public.sales_money_num(p ->> 'value') >= 0 then
      update public.coach_leads set value = least(public.sales_money_num(p ->> 'value'), 9999999) where id = l.id;
    end if;
  elsif r_ = 'follow_up' then
    insert into public.coach_lead_tasks (lead_id, ws, what, due, who, created_by)
      values (l.id, l.ws, left(coalesce(nullif(btrim(coalesce(p ->> 'note', '')), ''), 'Follow up after the call'), 200),
              coalesce(due_, (now() at time zone zone)::date + 2), coalesce(c.closer, l.closer, l.setter, l.ws), me);
  else
    to_ := public.sales_stage_of(l.ws, 'lost');
    perform public.sales_lead_move(l.id, to_, jsonb_build_object(
      'why', case when r_ = 'not_fit' then 'fit' else left(btrim(p ->> 'why'), 24) end,
      'note', left(btrim(coalesce(p ->> 'note', '')), 200)));
  end if;
  return jsonb_build_object('sale', sale_);
end;
$$;

-- ---------- the sale ----------
create function public.sales_sale_json(s public.coach_sales) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select case when s.id is null then null
    when not public.sales_money(s.ws) then
      jsonb_build_object('id', s.id, 'lead', s.lead_id, 'wonAt', s.won_at, 'offer', s.offer, 'call', s.call_id,
        'setter', s.setter, 'closer', s.closer, 'note', coalesce(s.body ->> 'note', ''), 'money', false)
    else
      jsonb_build_object('id', s.id, 'lead', s.lead_id, 'wonAt', s.won_at, 'offer', s.offer, 'call', s.call_id,
        'setter', s.setter, 'closer', s.closer, 'note', coalesce(s.body ->> 'note', ''), 'money', true,
        'value', s.value, 'plan', coalesce(s.body -> 'plan', '{}'::jsonb),
        'pays', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'on', p.paid_on, 'amount', p.amount,
                   'cur', p.currency, 'how', p.how, 'note', coalesce(p.note, ''), 'ref', coalesce(p.ref, ''),
                   'src', p.src) order by p.paid_on, p.created_at)
                   from public.coach_sale_payments p where p.sale_id = s.id), '[]'::jsonb))
  end;
$$;
revoke all on function public.sales_sale_json(public.coach_sales) from public, anon, authenticated;

-- the sale a lead stands won by, or null
create function public.sales_sale(p_lead uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  s public.coach_sales;
begin
  select * into l from public.coach_leads x where x.id = p_lead;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  select * into s from public.coach_sales x where x.lead_id = l.id and x.void_at is null order by x.won_at desc limit 1;
  return public.sales_sale_json(s);
end;
$$;

-- What was sold: the offer's name, what it is worth over its term, how it is to be paid and the note for
-- whoever coaches them. The owner or a closer writes it; an amount only by someone who may see money.
-- p: offer, value, plan { dep { amount, due }, inst [{ id, due, amount }] }, note
create function public.sales_sale_save(p_lead uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  s public.coach_sales;
  role text;
  money boolean;
  v numeric;
  body_ jsonb;
begin
  select * into l from public.coach_leads x where x.id = p_lead for update;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  role := public.sales_role(l.ws);
  if role = 'setter' then raise exception 'not_allowed'; end if;
  select * into s from public.coach_sales x where x.lead_id = l.id and x.void_at is null
   order by x.won_at desc limit 1 for update;
  if s.id is null then raise exception 'no_sale'; end if;
  money := public.sales_money(l.ws);
  body_ := s.body;
  if p ? 'note' then
    body_ := body_ || jsonb_build_object('note', left(btrim(coalesce(p ->> 'note', '')), 1200));
  end if;
  if money and p ? 'plan' then
    body_ := body_ || jsonb_build_object('plan', public.sales_plan_clean(p -> 'plan'));
  end if;
  v := s.value;
  if money and p ? 'value' then
    v := case when public.sales_money_num(p ->> 'value') >= 0 then public.sales_money_num(p ->> 'value') end;
  end if;
  update public.coach_sales
     set value = v, body = body_,
         offer = case when p ? 'offer' then left(btrim(coalesce(p ->> 'offer', '')), 60) else offer end
   where id = s.id returning * into s;
  if money and p ? 'value' then update public.coach_leads set value = v where id = l.id; end if;
  perform public.sales_event(l.id, l.ws, 'sale_set', jsonb_strip_nulls(jsonb_build_object('offer', nullif(s.offer, ''),
    'value', case when money and p ? 'value' then true end,
    'inst', case when p ? 'plan' then jsonb_array_length(coalesce(body_ #> '{plan,inst}', '[]'::jsonb)) end,
    'note', case when p ? 'note' then true end)));
  return public.sales_sale_json(s);
end;
$$;

-- A payment against a sale, typed in: when, how much (a refund is below zero), how, and the instalment or
-- deposit it pays, if any. p: id (to change one), on, amount, how, note, ref
create function public.sales_pay_put(p_sale uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  s public.coach_sales;
  l public.coach_leads;
  amt numeric := public.sales_money_num(p ->> 'amount');
  on_ date := case when coalesce(p ->> 'on', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'on')::date end;
  ref_ text := nullif(left(coalesce(p ->> 'ref', ''), 12), '');
  cur_ text;
  id_ uuid := nullif(p ->> 'id', '')::uuid;
begin
  select * into s from public.coach_sales x where x.id = p_sale and x.void_at is null for update;
  select * into l from public.coach_leads x where x.id = s.lead_id;
  if s.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if public.sales_role(l.ws) = 'setter' or not public.sales_money(l.ws) then raise exception 'not_allowed'; end if;
  if amt is null or amt = 0 then raise exception 'bad_amount'; end if;
  if on_ is null or on_ > current_date + 1 or on_ < current_date - 3660 then raise exception 'bad_day'; end if;
  if ref_ is not null and ref_ <> 'dep' and not exists (
       select 1 from jsonb_array_elements(coalesce(s.body #> '{plan,inst}', '[]'::jsonb)) x where x ->> 'id' = ref_) then
    ref_ := null;
  end if;
  cur_ := coalesce((select nullif(st.body ->> 'cur', '') from public.coach_sales_settings st where st.ws = l.ws), 'EUR');
  if cur_ !~ '^[A-Z]{3}$' then cur_ := 'EUR'; end if;
  if id_ is not null then
    update public.coach_sale_payments
       set paid_on = on_, amount = amt, how = left(coalesce(p ->> 'how', ''), 16),
           note = nullif(left(btrim(coalesce(p ->> 'note', '')), 300), ''), ref = ref_
     where id = id_ and sale_id = s.id and src = 'typed';
    if not found then raise exception 'not_found'; end if;
  else
    if (select count(*) from public.coach_sale_payments x where x.sale_id = s.id) >= 120 then raise exception 'too_many'; end if;
    insert into public.coach_sale_payments (sale_id, ws, kind, paid_on, amount, currency, how, note, ref, src, by)
      values (s.id, l.ws, 'sale', on_, amt, cur_, left(coalesce(p ->> 'how', ''), 16),
              nullif(left(btrim(coalesce(p ->> 'note', '')), 300), ''), ref_, 'typed', me);
    -- no amount in the timeline: someone who may not see money reads it too
    perform public.sales_event(l.id, l.ws, 'paid', jsonb_build_object('on', on_, 'refund', amt < 0));
  end if;
  return public.sales_sale_json(s);
end;
$$;

create function public.sales_pay_drop(p_id uuid) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  pay public.coach_sale_payments;
  s public.coach_sales;
  l public.coach_leads;
begin
  select * into pay from public.coach_sale_payments x where x.id = p_id and x.kind = 'sale' and x.src = 'typed' for update;
  select * into s from public.coach_sales x where x.id = pay.sale_id;
  select * into l from public.coach_leads x where x.id = s.lead_id;
  if pay.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if public.sales_role(l.ws) = 'setter' or not public.sales_money(l.ws) then raise exception 'not_allowed'; end if;
  delete from public.coach_sale_payments where id = pay.id;
  perform public.sales_event(l.id, l.ws, 'unpaid', jsonb_build_object('on', pay.paid_on));
  return public.sales_sale_json(s);
end;
$$;

-- Every part of a payment plan not yet covered by the payments that name it, for the sales the caller may
-- see: who, which part, when it falls due, how much and how much of it has come in. Empty for someone who
-- may not see money.
create function public.sales_owed(p_ws uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.sales_role(p_ws) is null then raise exception 'not_allowed'; end if;
  if not public.sales_money(p_ws) then return '[]'::jsonb; end if;
  return coalesce((
    with parts as (
      select s.id as sale, s.lead_id, 'dep'::text as ref, (s.body #>> '{plan,dep,due}')::date as due,
             (s.body #>> '{plan,dep,amount}')::numeric as amount
        from public.coach_sales s
       where s.ws = p_ws and s.void_at is null and s.body #> '{plan,dep}' is not null
      union all
      select s.id, s.lead_id, x ->> 'id', (x ->> 'due')::date, (x ->> 'amount')::numeric
        from public.coach_sales s, jsonb_array_elements(coalesce(s.body #> '{plan,inst}', '[]'::jsonb)) x
       where s.ws = p_ws and s.void_at is null
    ),
    owed as (
      select q.*, coalesce((select sum(p.amount) from public.coach_sale_payments p
                             where p.sale_id = q.sale and p.ref = q.ref), 0) as paid
        from parts q
    )
    select jsonb_agg(jsonb_build_object('sale', o.sale, 'lead', o.lead_id, 'name', btrim(l.first || ' ' || l.last),
             'ref', o.ref, 'due', o.due, 'amount', o.amount, 'paid', o.paid) order by o.due, l.first)
      from owed o join public.coach_leads l on l.id = o.lead_id
     where o.paid < o.amount and l.merged_into is null and public.sales_sees(l)), '[]'::jsonb);
end;
$$;

-- ---------- the hand-over ----------
-- What the person who coaches a client may read of the lead they were: the offer's name, the note written
-- for them, and the answers the lead gave to the qualifying questions and to forms. No amount, no sales note,
-- no conversation. Null when this client was never a lead.
create function public.sales_handover(p_link uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  k public.coach_links;
  l public.coach_leads;
  s public.coach_sales;
begin
  select * into k from public.coach_links x where x.id = p_link;
  if k.id is null or me is null or k.coach_id <> me then raise exception 'not_found'; end if;
  select * into l from public.coach_leads x where x.link_id = k.id and x.merged_into is null order by x.created_at limit 1;
  if l.id is null then return null; end if;
  select * into s from public.coach_sales x where x.lead_id = l.id and x.void_at is null order by x.won_at desc limit 1;
  return jsonb_build_object(
    'first', l.first, 'wonAt', s.won_at, 'offer', coalesce(s.offer, ''), 'note', coalesce(s.body ->> 'note', ''),
    'qs', coalesce((select st.body -> 'qual' from public.coach_sales_settings st where st.ws = l.ws), '[]'::jsonb),
    'qual', l.qual,
    'forms', coalesce((select jsonb_agg(jsonb_build_object('form', f.form, 'answeredAt', f.answered_at,
                 'answers', f.answers) order by f.answered_at)
                 from public.coach_lead_forms f where f.lead_id = l.id and f.answered_at is not null), '[]'::jsonb));
end;
$$;

-- ---------- handing leads on ----------
-- The owner moves everything one person holds to another (or to nobody, p_to null: the setter's leads go back
-- to the pool and the closer's are left for the owner to give out): the open leads they set or close, their
-- open follow-ups and their calls still to come. Won and lost leads keep who worked them. Returns how many
-- leads changed hands.
create function public.sales_leads_hand_on(p_ws uuid, p_from uuid, p_to uuid) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_leads;
  n integer := 0;
  ns uuid;
  nc uuid;
begin
  if me is null or p_ws is null or p_ws <> me then raise exception 'not_allowed'; end if;
  if p_from is null or p_from is not distinct from p_to then raise exception 'bad_people'; end if;
  if p_to is not null and p_to <> p_ws and not public.sales_has_role(p_ws, p_to, 'setter')
     and not public.sales_has_role(p_ws, p_to, 'closer') then
    raise exception 'not_in_team';
  end if;
  for l in select * from public.coach_leads x
            where x.ws = p_ws and x.merged_into is null and x.kind not in ('won', 'lost')
              and p_from in (x.setter, x.closer) for update loop
    ns := case when l.setter = p_from then
                 case when p_to is null or public.sales_has_role(p_ws, p_to, 'setter') then p_to else p_ws end
               else l.setter end;
    nc := case when l.closer = p_from then
                 case when p_to is null or public.sales_has_role(p_ws, p_to, 'closer') then p_to else p_ws end
               else l.closer end;
    update public.coach_leads set setter = ns, closer = nc where id = l.id;
    perform public.sales_event(l.id, l.ws, 'owner', jsonb_build_object('setter', ns, 'closer', nc,
      'was', jsonb_build_object('setter', l.setter, 'closer', l.closer), 'handed', true));
    update public.coach_calls c
       set setter = case when c.setter = p_from then ns else c.setter end,
           closer = case when c.closer = p_from then nc else c.closer end
     where c.lead_id = l.id and c.outcome is null and c.cancelled_at is null and c.starts_at > now()
       and p_from in (c.setter, c.closer);
    n := n + 1;
  end loop;
  update public.coach_lead_tasks t set who = coalesce(p_to, p_ws)
   where t.ws = p_ws and t.who = p_from and t.done_at is null;
  return n;
end;
$$;

-- ---------- who may call what ----------
do $$
declare
  f text;
begin
  foreach f in array array[
    'sales_call_get(uuid)', 'sales_call_note(uuid, jsonb)', 'sales_call_close(uuid, jsonb)', 'sales_sale(uuid)',
    'sales_sale_save(uuid, jsonb)', 'sales_pay_put(uuid, jsonb)', 'sales_pay_drop(uuid)', 'sales_owed(uuid)',
    'sales_handover(uuid)', 'sales_leads_hand_on(uuid, uuid, uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
