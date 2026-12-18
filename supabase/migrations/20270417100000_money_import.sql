-- Money wave B5: past payments brought in from a file.
--
-- The coach's app reads a bank statement or Stripe's payments export on the device (payimport.js), matches each
-- row to a client by an email the coach holds or their exact full name, and sends only the rows the coach ticked:
-- a day, an amount, a currency, the client and a key made from what the row said. Nothing else of the file leaves
-- the device. Each row becomes a typed payment of kind fee, filed to the client's term on that day where there is
-- one, with how = 'import'.
--
--   * The key ('imp:' and sixteen hex characters) is kept as the payment's ref, and a partial unique index refuses
--     a key the coach already holds, so the same file brought in twice adds nothing the second time.
--   * A row is written straight into coach_sale_payments, not through money_pay_put, so a fee from before Ember
--     is never spent against a sale's plan and its key is never lost.
--   * A client must be the caller's own (their link, or 'h:' for one kept by hand), as money_pay_put asks.

create unique index coach_sale_payments_import on public.coach_sale_payments (ws, ref)
  where ref like 'imp:%';

-- p_rows: [{ key, paid_on, amount, currency, client_ref }], 500 at most. Answers { added, had, bad }.
create function public.money_pays_import(p_rows jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r jsonb;
  v_ref text; v_key text; v_on date; v_amt numeric; v_cur text; v_term uuid;
  n_add integer := 0; n_had integer := 0; n_bad integer := 0;
  today_ date := (now() at time zone 'Europe/Dublin')::date;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'rows' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      v_key := r ->> 'key';
      v_ref := nullif(btrim(coalesce(r ->> 'client_ref', '')), '');
      v_on := (r ->> 'paid_on')::date;
      v_amt := round((r ->> 'amount')::numeric, 2);
      v_cur := upper(coalesce(nullif(r ->> 'currency', ''), 'EUR'));
      if coalesce(v_key, '') !~ '^imp:[0-9a-f]{16}$' or v_ref is null or v_on is null or v_on > today_
         or v_on < date '2000-01-01' or v_amt is null or v_amt <= 0 or v_amt > 100000 or v_cur !~ '^[A-Z]{3}$' then
        n_bad := n_bad + 1;
        continue;
      end if;
      if v_ref !~ '^h:' then
        perform 1 from public.coach_links l
          where l.id::text = v_ref and l.coach_id = me and l.client_id is distinct from me;
        if not found then n_bad := n_bad + 1; continue; end if;
      elsif v_ref !~ '^h:[A-Za-z0-9_:-]{1,60}$' then
        n_bad := n_bad + 1;
        continue;
      end if;
      select t.id into v_term from public.client_terms t
        where t.coach_id = me and t.client_ref = v_ref and t.starts_on <= v_on
          and (t.ended_on is null or t.ended_on > v_on)
        order by t.starts_on desc limit 1;
      insert into public.coach_sale_payments (ws, kind, client_ref, term_id, paid_on, amount, currency, how, ref,
          src, by)
        values (me, 'fee', v_ref, v_term, v_on, v_amt, v_cur, 'import', v_key, 'typed', me)
        on conflict (ws, ref) where ref like 'imp:%' do nothing;
      if found then n_add := n_add + 1; else n_had := n_had + 1; end if;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
                   or numeric_value_out_of_range then
      n_bad := n_bad + 1;
    end;
  end loop;
  return jsonb_build_object('added', n_add, 'had', n_had, 'bad', n_bad);
end;
$$;

revoke all on function public.money_pays_import(jsonb) from public, anon;
grant execute on function public.money_pays_import(jsonb) to authenticated;
