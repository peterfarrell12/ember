-- Money wave B7: a pause moves the term.
--
-- A coach whose client takes a break chooses what happens to the money; nothing happens by itself.
--
--   * The fee pauses too (client_term_pause): the open term closes today as 'paused', so from today nothing falls
--     due for it and recurring income leaves the client out. Neither "lost" nor "new" counts it: a paused term is
--     not a client who left, and the term that starts the fee again names it as the one before (next_id).
--   * The fee carries on: nothing changes here. When the client is back the app offers to move a fixed term's end
--     by the days they were away, through client_term_put with the new end, as any change to the end is made.
--   * Starting the fee again (client_term_resume) opens a new term from today with the same fee, how often,
--     currency, offer and sale. With p_move a fixed term's end moves by the days paused; without it the end stays.
--     The next fee falls due today, so the fee periods move with the pause.
--   * A fee paid in full is never paused: it was paid for the whole term. Only the coach's own terms.

alter table public.client_terms drop constraint client_terms_closed_check;
alter table public.client_terms add constraint client_terms_closed_check
  check (closed in ('renewed', 'changed', 'left', 'paused'));

create function public.client_term_pause(p_id uuid) returns public.client_terms
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.client_terms;
  v_today date := (now() at time zone 'Europe/Dublin')::date;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into t from public.client_terms x where x.id = p_id and x.coach_id = me;
  if t.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if t.ended_on is not null then raise exception 'closed' using errcode = '22023'; end if;
  if t.every = 'full' then raise exception 'full' using errcode = '22023'; end if;
  if t.kind <> 'rolling' and t.ends_on <= v_today then raise exception 'ended' using errcode = '22023'; end if;
  update public.client_terms x set ended_on = greatest(v_today, x.starts_on), closed = 'paused', updated_at = now()
    where x.id = t.id
    returning * into t;
  return t;
end;
$$;

create function public.client_term_resume(p_id uuid, p_move boolean) returns public.client_terms
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.client_terms;
  r public.client_terms;
  v_today date := (now() at time zone 'Europe/Dublin')::date;
  v_end date;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into t from public.client_terms x where x.id = p_id and x.coach_id = me;
  if t.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if t.closed is distinct from 'paused' or t.next_id is not null then raise exception 'not_paused' using errcode = '22023'; end if;
  if t.kind <> 'rolling' then
    v_end := t.ends_on + case when coalesce(p_move, false) then greatest(0, v_today - t.ended_on) else 0 end;
    if v_end <= v_today then raise exception 'ended' using errcode = '22023'; end if;
  end if;
  insert into public.client_terms (coach_id, client_ref, link_id, name, starts_on, kind, len, ends_on, fee, currency,
      every, note, sale_id, offer_id)
    values (me, t.client_ref, t.link_id, t.name, v_today, t.kind, t.len, v_end, t.fee, t.currency, t.every, t.note,
      t.sale_id, t.offer_id)
    returning * into r;
  update public.client_terms x set next_id = r.id, updated_at = now() where x.id = t.id;
  return r;
exception
  when unique_violation then raise exception 'open' using errcode = '23505';
end;
$$;

revoke all on function public.client_term_pause(uuid) from public, anon;
revoke all on function public.client_term_resume(uuid, boolean) from public, anon;
grant execute on function public.client_term_pause(uuid) to authenticated;
grant execute on function public.client_term_resume(uuid, boolean) to authenticated;

-- When the coaching ends while the fee is paused, the client has left: the paused term becomes 'left', keeping the
-- day the fee stopped, so Money counts them as gone and asks why. Otherwise as in 20270218100000.
create or replace function public.client_terms_on_end() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  d date := (now() at time zone 'Europe/Dublin')::date;
begin
  delete from public.client_terms n
    where n.link_id = old.id and n.ended_on is null and n.starts_on > d
      and exists (select 1 from public.client_terms o where o.next_id = n.id)
      and not exists (select 1 from public.coach_sale_payments y where y.term_id = n.id);
  update public.client_terms t
    set ended_on = greatest(d, t.starts_on), closed = 'left', updated_at = now()
    where t.link_id = old.id and (t.ended_on is null or (t.closed = 'renewed' and t.ended_on > d));
  update public.client_terms t set closed = 'left', updated_at = now()
    where t.link_id = old.id and t.closed = 'paused' and t.next_id is null;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
