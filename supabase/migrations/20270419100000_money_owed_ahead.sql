-- Money, round two (18 December 2026): "This month" and "Coming in" read the one schedule a little ahead.
--
-- money_owed_ahead(p_days) is money_owed as it will stand p_days from today (Dublin), 0 to 62: every plan part and
-- fee period falling due by then, less what has been paid, each counted once, exactly as money_owed_core counts it.
-- Nothing new is stored. It is the caller's own workspace only, and only for a signed-in coach.
create function public.money_owed_ahead(p_days integer) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', o.k, 'id', o.id, 'lead', o.lead, 'client_ref', o.client_ref,
           'name', o.name, 'ref', o.ref, 'due', o.due, 'amount', o.amount, 'left', o.lft, 'late', o.late,
           'currency', o.currency) order by o.due, o.name), '[]'::jsonb)
    from public.money_owed_core((select auth.uid()),
           (now() at time zone 'Europe/Dublin')::date + least(greatest(coalesce(p_days, 0), 0), 62)) o
    where (select auth.uid()) is not null
$$;
revoke all on function public.money_owed_ahead(integer) from public, anon;
grant execute on function public.money_owed_ahead(integer) to authenticated;
