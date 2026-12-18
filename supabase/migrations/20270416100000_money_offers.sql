-- Money wave B4: offers as one list.
--
-- Sales keeps the list of what a coach sells (coach_sales_settings.body -> 'offers', each { id, n, ... }). A term
-- now names one of them by its id (client_terms.offer_id), so an offer renamed in Sales is renamed on Money with
-- nothing to copy. Money reads the list only through money_offers(), the owner's own, names and ids only.
--
--   * A new term takes its offer from the term it follows (a fee changed, a renewal), so a client's offer carries
--     on without the coach choosing it again; failing that, from its won sale, matched to the list by the sale's
--     offer name (Sales keeps that as words); failing that, none. The trigger does it, so client_term_put and
--     client_term_outcome are not written out again.
--   * client_term_offer(p_id, p_offer) sets or clears it on one open or closed term of the caller's own. An id
--     that is not on the caller's list is refused, so nothing is guessed.
--   * By offer on the Money page is worked out on the device from the terms and this list (byOffer in terms.js),
--     with "No offer" for the rest, so the rows add up to the whole.

alter table public.client_terms
  add column offer_id text check (offer_id ~ '^[a-z0-9]{2,12}$');

-- the owner's offers, id and name, in Sales' order
create function public.money_offers() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o ->> 'id', 'n', left(o ->> 'n', 60)) order by i), '[]'::jsonb)
  from public.coach_sales_settings s,
       jsonb_array_elements(case when jsonb_typeof(s.body -> 'offers') = 'array' then s.body -> 'offers' else '[]'::jsonb end)
         with ordinality as x(o, i)
  where s.ws = (select auth.uid())
    and coalesce(o ->> 'id', '') ~ '^[a-z0-9]{2,12}$'
    and btrim(coalesce(o ->> 'n', '')) <> '';
$$;

-- the offer a new term carries when nobody named one
create function public.client_terms_offer_in() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
begin
  if new.offer_id is not null then return new; end if;
  select t.offer_id into new.offer_id from public.client_terms t
    where t.coach_id = new.coach_id and t.client_ref = new.client_ref and t.offer_id is not null
      and t.id is distinct from new.id
    order by t.starts_on desc, t.created_at desc
    limit 1;
  if new.offer_id is null and new.sale_id is not null then
    select lower(btrim(s.offer)) into v_name from public.coach_sales s where s.id = new.sale_id;
    if coalesce(v_name, '') <> '' then
      select o ->> 'id' into new.offer_id
        from public.coach_sales_settings st,
             jsonb_array_elements(case when jsonb_typeof(st.body -> 'offers') = 'array' then st.body -> 'offers' else '[]'::jsonb end) o
        where st.ws = new.coach_id and lower(btrim(o ->> 'n')) = v_name
          and coalesce(o ->> 'id', '') ~ '^[a-z0-9]{2,12}$'
        limit 1;
    end if;
  end if;
  return new;
end;
$$;
create trigger client_terms_offer_in before insert on public.client_terms
  for each row execute function public.client_terms_offer_in();

-- set or clear the offer a term names; '' clears it
create function public.client_term_offer(p_id uuid, p_offer text) returns public.client_terms
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v text := nullif(btrim(coalesce(p_offer, '')), '');
  r public.client_terms;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if v is not null and not exists (select 1 from jsonb_array_elements(public.money_offers()) o where o ->> 'id' = v) then
    raise exception 'no_offer' using errcode = '22023';
  end if;
  update public.client_terms t set offer_id = v, updated_at = now()
    where t.id = p_id and t.coach_id = me
    returning * into r;
  if r.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  return r;
end;
$$;

revoke all on function public.money_offers() from public, anon;
revoke all on function public.client_term_offer(uuid, text) from public, anon;
revoke all on function public.client_terms_offer_in() from public, anon, authenticated;
grant execute on function public.money_offers() to authenticated;
grant execute on function public.client_term_offer(uuid, text) to authenticated;
