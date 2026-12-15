-- Ask Ember AI (build thread 41; owner's approval, 15 December 2026, of "Ask Ember AI and the Ember AI page:
-- the plan": https://claude.ai/artifact/44mfLFLrfsiUPZNYV8bHGk).
--
--   - coach_ai_memory: what Ember AI is told about a coach's business. A form the coach fills in, reads and
--     wipes: business facts and words to avoid. Nothing is learned by itself and nothing about a client or a
--     lead belongs in it (the app refuses a line that names one). Nobody reads the table through the API:
--     the coach goes through ai_memory_list / _save / _delete / _forget, and the `ai` server function through
--     ai_memory_of. The kinds `voice` and `sample` are kept for the content work and cannot be written yet.
--   - sales_lead_for_ai: what Ember AI may be told about one lead, read as the caller, so the wall round a
--     lead (sales_sees) decides it. First name, stage, source, days in the stage, what the lead wrote, the
--     coach's dated notes and call outcomes. Never a surname, an email, a phone number, a handle or money.
--   - ai_seat_of: answers for someone who only holds a seat in another coach's Sales, so their allowance is
--     the seat's (ai_desk_of) and the `ai` function keeps them to leads and help.

-- ---------- memory ----------
create table public.coach_ai_memory (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid not null references auth.users on delete cascade,
  kind       text not null check (kind in ('fact', 'avoid', 'voice', 'sample')),
  head       text not null default '' check (char_length(head) <= 16),
  t          text not null check (char_length(btrim(t)) between 1 and 300),
  changed_at timestamptz not null default now()
);
create index coach_ai_memory_owner on public.coach_ai_memory (owner, kind, changed_at);
alter table public.coach_ai_memory enable row level security;
revoke all on table public.coach_ai_memory from anon, authenticated;

-- the coach's own lines, oldest first
create function public.ai_memory_list() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'head', m.head, 't', m.t, 'at', m.changed_at)
                            order by m.changed_at, m.id), '[]'::jsonb)
    from public.coach_ai_memory m
   where m.owner = (select auth.uid()) and m.kind in ('fact', 'avoid');
$$;

-- Save one line. A fact under a fixed heading replaces the one there; free facts and words to avoid are
-- added, up to twelve facts and twenty words. Keep the figures in step with MEM_MAX in _shared/ask.js.
create function public.ai_memory_save(p jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  kind_ text := coalesce(p ->> 'kind', '');
  head_ text := coalesce(p ->> 'head', '');
  t_ text := btrim(regexp_replace(coalesce(p ->> 't', ''), '\s+', ' ', 'g'));
  id_ uuid;
  n integer;
begin
  if me is null then raise exception 'not_allowed'; end if;
  if kind_ not in ('fact', 'avoid') then raise exception 'bad_kind'; end if;
  if kind_ = 'avoid' then head_ := ''; t_ := left(t_, 40);
  else
    if head_ not in ('who', 'offer', 'price', 'call', 'link') then head_ := 'free'; end if;
    t_ := left(t_, 300);
  end if;
  if t_ = '' then raise exception 'empty'; end if;
  perform pg_advisory_xact_lock(hashtextextended('aimem:' || me::text, 0));
  if kind_ = 'fact' and head_ <> 'free' then
    update public.coach_ai_memory set t = t_, changed_at = now()
     where owner = me and kind = 'fact' and head = head_ returning id into id_;
    if id_ is not null then return id_; end if;
  end if;
  select m.id into id_ from public.coach_ai_memory m
   where m.owner = me and m.kind = kind_ and m.head = head_ and lower(m.t) = lower(t_) limit 1;
  if id_ is not null then return id_; end if;
  select count(*) into n from public.coach_ai_memory m where m.owner = me and m.kind = kind_;
  if (kind_ = 'fact' and n >= 12) or (kind_ = 'avoid' and n >= 20) then raise exception 'full'; end if;
  insert into public.coach_ai_memory (owner, kind, head, t) values (me, kind_, head_, t_) returning id into id_;
  return id_;
end;
$$;

create function public.ai_memory_delete(p_id uuid) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.coach_ai_memory m where m.id = p_id and m.owner = (select auth.uid());
$$;

-- Forget everything: every line, the reserved kinds included. How many went.
create function public.ai_memory_forget() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.coach_ai_memory m where m.owner = (select auth.uid());
  get diagnostics n = row_count;
  return n;
end;
$$;

-- for the `ai` server function only: the lines of one coach, for a request made in their workspace
create function public.ai_memory_of(p_owner uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', m.kind, 'head', m.head, 't', m.t) order by m.changed_at, m.id), '[]'::jsonb)
    from public.coach_ai_memory m
   where m.owner = p_owner and m.kind in ('fact', 'avoid');
$$;

revoke all on function public.ai_memory_list() from public, anon;
revoke all on function public.ai_memory_save(jsonb) from public, anon;
revoke all on function public.ai_memory_delete(uuid) from public, anon;
revoke all on function public.ai_memory_forget() from public, anon;
revoke all on function public.ai_memory_of(uuid) from public, anon, authenticated;
grant execute on function public.ai_memory_list() to authenticated;
grant execute on function public.ai_memory_save(jsonb) to authenticated;
grant execute on function public.ai_memory_delete(uuid) to authenticated;
grant execute on function public.ai_memory_forget() to authenticated;
grant execute on function public.ai_memory_of(uuid) to service_role;

-- ---------- one lead, as Ember AI may be told it ----------
-- Their own surname is taken out of anything written, since what a lead wrote often signs off with it.
create function public.sales_ai_clean(p text, p_last text) returns text
  language sql immutable set search_path = ''
as $$
  select case
    when char_length(btrim(coalesce(p_last, ''))) < 3 then coalesce(p, '')
    else regexp_replace(coalesce(p, ''),
           '\m' || regexp_replace(btrim(p_last), '([^[:alnum:] ])', '\\\1', 'g') || '\M', '', 'gi')
  end;
$$;
revoke all on function public.sales_ai_clean(text, text) from public, anon, authenticated;

create function public.sales_lead_for_ai(p_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.coach_leads;
begin
  select * into l from public.coach_leads x where x.id = p_id and x.merged_into is null;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  return jsonb_build_object(
    'ws', l.ws,
    'first', split_part(btrim(l.first), ' ', 1),
    'stage', coalesce((select s ->> 'n' from jsonb_array_elements(public.sales_stages(l.ws)) s
                        where s ->> 'k' = l.stage limit 1), l.kind),
    'src', l.src,
    'days', floor(extract(epoch from (now() - l.stage_at)) / 86400)::integer,
    -- what they wrote: their application or enquiry, and what the coach logged as said by them, oldest first
    'wrote', left(coalesce((select string_agg(public.sales_ai_clean(w.t, l.last), E'\n' order by w.at, w.id)
               from (select e.id, e.at, left(e.body ->> 't', 800) as t
                       from public.coach_lead_events e
                      where e.lead_id = l.id
                        and (e.kind in ('applied', 'enquiry') or (e.kind = 'talk' and e.body ->> 'dir' = 'them'))
                        and coalesce(e.body ->> 't', '') <> ''
                      order by e.at desc, e.id desc limit 6) w), ''), 1500),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('at', n.at::date, 't', public.sales_ai_clean(n.t, l.last))
                                        order by n.at, n.id)
               from (select e.id, e.at, left(e.body ->> 't', 400) as t
                       from public.coach_lead_events e
                      where e.lead_id = l.id and e.kind = 'note' and coalesce(e.body ->> 't', '') <> ''
                      order by e.at desc, e.id desc limit 12) n), '[]'::jsonb),
    'calls', coalesce((select jsonb_agg(jsonb_build_object('at', c.starts_at::date, 'outcome',
                 case when c.cancelled_at is not null then 'cancelled'
                      when c.outcome = 'no_show' then 'no show'
                      when c.outcome = 'showed' then 'showed' || coalesce(', ' || replace(c.result, '_', ' '), '')
                      when c.starts_at > now() then 'booked'
                      else 'no outcome logged' end) order by c.starts_at)
               from (select * from public.coach_calls c0 where c0.lead_id = l.id
                      order by c0.starts_at desc limit 6) c), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.sales_lead_for_ai(uuid) from public, anon;
grant execute on function public.sales_lead_for_ai(uuid) to authenticated;

-- ---------- who only holds a seat ----------
-- 'setter', 'closer' or 'both' for someone with an active seat in another coach's Sales and no client of
-- their own; null for everyone else, a coach who also holds a seat included (their desk is their own).
create or replace function public.ai_seat_of(p_user uuid) returns text
  language sql stable security definer set search_path = ''
as $$
  select case when bool_or(s.setter) and bool_or(s.closer) then 'both'
              when bool_or(s.setter) then 'setter'
              when bool_or(s.closer) then 'closer' end
    from public.coach_sales_seats s
   where s.user_id = p_user and s.status = 'active' and s.ws <> p_user
     and not exists (select 1 from public.coach_links k
                      where k.coach_id = p_user and k.status in ('invited', 'active', 'paused'));
$$;
revoke all on function public.ai_seat_of(uuid) from public, anon, authenticated;
grant execute on function public.ai_seat_of(uuid) to service_role;
