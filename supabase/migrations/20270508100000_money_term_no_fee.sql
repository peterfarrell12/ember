-- A won sale whose package has no fee on it starts the client's term too (Peter's word, 21 December 2026, "want
-- everything built"; the last of the seams pass's $2, which Money wave C left out). Until now someone who said yes to
-- such a package and accepted had no term at all, so their renewal never came up.
--
-- What changes in terms_from_sale_on_link (20270506100000_money_cards.sql), and nothing else in it does:
--   - Where neither the package's fee nor a payment in one go says what they pay, the term still starts on the day
--     they accept, as long as the package says (1 to 60 months), or rolling where it says nothing.
--   - Its fee is left empty, and its note says so. No fee is worked out from an instalment plan, and a term with no
--     fee is in no recurring figure and owes nothing (money_owed_core, money_figures).
--   - A sale that names no package on the coach's list still starts nothing: there is nothing to say how long.

create or replace function public.terms_from_sale_on_link() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  s public.coach_sales;
  o jsonb;
  v_fee numeric;
  v_every text;
  v_months integer;
  v_len integer;
  v_note text := 'Started from the sale when they accepted. Check it.';
  v_parts integer;
  v_cur text;
  v_today date := (now() at time zone 'Europe/Dublin')::date;
begin
  if not (new.status = 'active' and old.status = 'invited') or new.client_id = new.coach_id then return new; end if;
  select * into l from public.coach_leads x where x.ws = new.coach_id and x.link_id = new.id and x.merged_into is null
    order by x.stage_at desc nulls last limit 1;
  if l.id is null then return new; end if;
  select * into s from public.coach_sales x where x.lead_id = l.id and x.ws = new.coach_id and x.void_at is null
    order by x.won_at desc nulls last limit 1;
  if s.id is null then return new; end if;
  if exists (select 1 from public.client_terms t where t.coach_id = new.coach_id and t.client_ref = new.id::text
               and t.ended_on is null) then return new; end if;
  select x into o from public.coach_sales_settings st,
       jsonb_array_elements(case when jsonb_typeof(st.body -> 'offers') = 'array' then st.body -> 'offers' else '[]'::jsonb end) x
    where st.ws = new.coach_id and lower(btrim(x ->> 'n')) = lower(btrim(coalesce(s.offer, '')))
    limit 1;
  v_cur := coalesce((select case when st.body ->> 'cur' ~ '^[A-Z]{3}$' then st.body ->> 'cur' end
                       from public.coach_sales_settings st where st.ws = new.coach_id), 'EUR');
  v_months := case when (o ->> 'months') ~ '^\d+$' then (o ->> 'months')::integer end;
  v_len := case when v_months between 1 and 60 then v_months end;
  if v_months not in (3, 6, 12) then v_months := null; end if;
  v_fee := case when (o ->> 'fee') ~ '^\d+(\.\d+)?$' then (o ->> 'fee')::numeric end;
  v_every := case when o ->> 'every' in ('week', '4wk', 'month', '3mo', '6mo', '12mo', 'full') then o ->> 'every' else 'month' end;
  if coalesce(v_fee, 0) > 0 then
    if v_months is null and v_every = 'full' then v_every := 'month'; end if;
  else
    v_parts := (case when jsonb_typeof(s.body #> '{plan,dep}') = 'object' then 1 else 0 end)
             + coalesce(case when jsonb_typeof(s.body #> '{plan,inst}') = 'array'
                             then jsonb_array_length(s.body #> '{plan,inst}') end,
                        case when (o ->> 'inst') ~ '^\d+$' then (o ->> 'inst')::integer end, 1);
    v_fee := coalesce(s.value, case when (o ->> 'value') ~ '^\d+(\.\d+)?$' then (o ->> 'value')::numeric end);
    if coalesce(v_fee, 0) > 0 and v_months is not null and v_parts <= 1 then
      v_every := 'full';
    else
      -- a package of the coach's with no fee on it: their dates start, and the fee waits for the coach
      if o is null then return new; end if;
      v_fee := null;
      v_every := 'month';
      v_months := v_len;
      v_note := 'Started from the sale when they accepted. The package has no fee on it, so none is set: add it if they pay one.';
    end if;
  end if;
  insert into public.client_terms (coach_id, client_ref, link_id, name, starts_on, kind, len, ends_on, fee,
      currency, every, sale_id, note)
    values (new.coach_id, new.id::text, new.id, left(btrim(l.first || ' ' || l.last), 40), v_today,
      case when v_months is null then 'rolling' else 'months' end, v_months,
      case when v_months is null then null else public.money_term_end(v_today, 'months', v_months) end,
      v_fee, v_cur, v_every, s.id, v_note);
  return new;
exception when others then
  raise warning 'terms_from_sale_on_link: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.terms_from_sale_on_link() from public, anon, authenticated;
