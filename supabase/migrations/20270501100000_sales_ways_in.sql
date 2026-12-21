-- Sales, rebuilt: round 3, ways in (owner's approval, 17 December 2026, "Approve as recommended", of
-- "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp; decision 3).
--
-- A coach brings their own Stripe prices in as what they sell (the pay function's stripe_import makes one
-- payment link a price, on the coach's own connected account, marked { ember: 'sale', ws }). When a lead pays
-- through it, Stripe's signed notice reaches the pay function, which reads the session again from Stripe and,
-- only once Stripe says it is paid, calls this. It is the only way a payment from Stripe reaches a sale.
--
--   * Run by the server only (service role); nobody can call it through the API.
--   * Once a session: a payment whose ref is already there is not written again, so a notice sent twice, or
--     the same session read twice, changes nothing.
--   * The lead is found by the email the payer gave Stripe (sales_same); someone new is added, named as they
--     named themselves on Stripe's page, with the source 'stripe'.
--   * The lead is moved to Won and a sale is written, once: the offer the price was brought in as (its `sp`) names
--     it and says what it is worth; failing that, what was paid. A lead already won keeps their sale and the
--     payment goes on it.
--   * The payment is a row of coach_sale_payments with src 'stripe' and the Stripe session as its ref, so it is
--     never mistaken for one typed in. The timeline's line carries no amount, as every 'paid' line.

create function public.sales_stripe_paid(p_ws uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  email_ text := lower(left(btrim(coalesce(p ->> 'email', '')), 120));
  name_ text := regexp_replace(left(btrim(coalesce(p ->> 'name', '')), 80), '\s+', ' ', 'g');
  ref_ text := 'stripe:' || left(regexp_replace(coalesce(p ->> 'ref', ''), '[^A-Za-z0-9_]', '', 'g'), 72);
  price_ text := left(coalesce(p ->> 'price', ''), 80);
  cents numeric := case when coalesce(p ->> 'amount', '') ~ '^\d{1,9}$' then (p ->> 'amount')::numeric end;
  cur_ text := upper(left(coalesce(p ->> 'currency', ''), 3));
  at_ timestamptz := coalesce(case when coalesce(p ->> 'at', '') <> '' then least((p ->> 'at')::timestamptz, now()) end, now());
  amt numeric;
  o jsonb;
  l public.coach_leads;
  s public.coach_sales;
  same uuid;
  won_ text;
  fresh boolean := false;
begin
  if p_ws is null or not exists (select 1 from auth.users u where u.id = p_ws) then raise exception 'not_found'; end if;
  if ref_ = 'stripe:' or cents is null or cents <= 0 or cur_ !~ '^[A-Z]{3}$' then raise exception 'bad_payment'; end if;
  if email_ !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'no_email'; end if;
  amt := round(cents / 100, 2);
  perform pg_advisory_xact_lock(hashtextextended('sales:' || p_ws::text, 0));
  if exists (select 1 from public.coach_sale_payments x where x.ws = p_ws and x.ref = ref_) then
    return jsonb_build_object('seen', true);
  end if;

  -- the offer this price was brought in as, if it is still on the list
  select x into o
    from public.coach_sales_settings st,
         jsonb_array_elements(case when jsonb_typeof(st.body -> 'offers') = 'array' then st.body -> 'offers' else '[]'::jsonb end) x
   where st.ws = p_ws and price_ <> '' and x ->> 'sp' = price_
   limit 1;

  same := public.sales_same(p_ws, email_, '', '');
  if same is not null then
    select * into l from public.coach_leads x where x.id = same for update;
  else
    insert into public.coach_leads (ws, first, last, email, src, stage, kind)
      values (p_ws,
        left(coalesce(nullif(split_part(name_, ' ', 1), ''), split_part(email_, '@', 1)), 40),
        left(btrim(substr(name_, length(split_part(name_, ' ', 1)) + 1)), 40),
        email_, 'stripe', public.sales_stage_of(p_ws, 'new'), 'new')
      returning * into l;
    insert into public.coach_lead_events (lead_id, ws, by, kind, body)
      values (l.id, l.ws, null, 'created', jsonb_build_object('how', 'stripe'));
  end if;

  if l.kind = 'won' then
    select * into s from public.coach_sales x where x.lead_id = l.id and x.void_at is null order by x.won_at desc limit 1;
  end if;
  if s.id is null then
    won_ := public.sales_stage_of(p_ws, 'won');
    if l.kind <> 'won' and won_ is not null then
      update public.coach_leads set stage = won_, kind = 'won', stage_at = now(), lost_reason = '', lost_note = '',
             back_on = null, noshow = false
       where id = l.id;
      insert into public.coach_lead_events (lead_id, ws, by, kind, body)
        values (l.id, l.ws, null, 'stage', jsonb_build_object('from', l.stage, 'to', won_, 'fk', l.kind, 'tk', 'won', 'how', 'stripe'));
    end if;
    insert into public.coach_sales (lead_id, ws, value, setter, closer, offer)
      values (l.id, l.ws,
        coalesce(case when coalesce(o ->> 'value', '') ~ '^\d+(\.\d+)?$' then least((o ->> 'value')::numeric, 9999999) end, amt),
        l.setter, l.closer, left(btrim(coalesce(o ->> 'n', '')), 60))
      returning * into s;
    insert into public.coach_lead_events (lead_id, ws, by, kind, body)
      values (l.id, l.ws, null, 'sale', jsonb_strip_nulls(jsonb_build_object('offer', nullif(s.offer, ''), 'how', 'stripe')));
    fresh := true;
  end if;

  insert into public.coach_sale_payments (sale_id, ws, kind, paid_on, amount, currency, how, ref, src, by)
    values (s.id, l.ws, 'sale', (at_ at time zone 'Europe/Dublin')::date, amt, cur_, 'card', ref_, 'stripe', null);
  insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
    values (l.id, l.ws, null, 'paid', jsonb_build_object('on', (at_ at time zone 'Europe/Dublin')::date, 'refund', false, 'src', 'stripe'), at_);
  update public.coach_leads set last_at = greatest(coalesce(last_at, at_), at_) where id = l.id;
  return jsonb_build_object('lead', l.id, 'sale', s.id, 'won', fresh, 'new', same is null);
end;
$$;
revoke all on function public.sales_stripe_paid(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.sales_stripe_paid(uuid, jsonb) to service_role;
