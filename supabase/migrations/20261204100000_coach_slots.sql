-- Times a coach is free for a call, and a client booking one of them.
--
--   coach_slots   a time the coach has put up. Only the coach reads the table: they see which link took each
--                 slot. A client never reads it. Their app asks coach_slots_for(link), which gives the open
--                 times of their own coach and the ones they hold themselves, and nothing about anyone else.
--   Booking is one statement that only succeeds while the slot is still open, so two clients cannot take the
--   same time. A client holds at most four times to come.

create table public.coach_slots (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null default auth.uid() references auth.users on delete cascade,
  starts_at  timestamptz not null,
  mins       integer not null default 30 check (mins between 10 and 240),
  label      text not null default '' check (char_length(label) <= 40),
  link_id    uuid references public.coach_links on delete set null,
  booked_at  timestamptz,
  created_at timestamptz not null default now(),
  unique (coach_id, starts_at)
);
create index coach_slots_coach on public.coach_slots (coach_id, starts_at);
alter table public.coach_slots enable row level security;
-- how many times the caller has up: asked from the insert rule, which cannot read its own table
create function public.coach_slots_count() returns bigint
  language sql stable security definer set search_path = ''
as $$
  select count(*) from public.coach_slots s where s.coach_id = (select auth.uid());
$$;
revoke all on function public.coach_slots_count() from public, anon;
grant execute on function public.coach_slots_count() to authenticated;
create policy "slots: a coach reads their own" on public.coach_slots
  for select to authenticated using (coach_id = (select auth.uid()));
create policy "slots: a coach puts up an open time within three months" on public.coach_slots
  for insert to authenticated with check (
    coach_id = (select auth.uid())
    and link_id is null
    and booked_at is null
    and starts_at > now()
    and starts_at < now() + interval '92 days'
    and public.coach_slots_count() < 400
  );
create policy "slots: a coach takes down their own" on public.coach_slots
  for delete to authenticated using (coach_id = (select auth.uid()));
revoke all on public.coach_slots from anon, authenticated;
grant select, delete on public.coach_slots to authenticated;
grant insert (starts_at, mins, label) on public.coach_slots to authenticated;

-- the client: the open times of their coach, and the ones they hold
create function public.coach_slots_for(p_link uuid)
  returns table (id uuid, starts_at timestamptz, mins integer, label text, mine boolean)
  language sql stable security definer set search_path = ''
as $$
  select s.id, s.starts_at, s.mins, s.label, s.link_id is not null as mine
    from public.coach_slots s
    join public.coach_links l on l.id = p_link
   where l.client_id = (select auth.uid())
     and l.status = 'active'
     and s.coach_id = l.coach_id
     and s.starts_at > now()
     and (s.link_id is null or s.link_id = p_link)
   order by s.starts_at
   limit 120;
$$;
revoke all on function public.coach_slots_for(uuid) from public, anon;
grant execute on function public.coach_slots_for(uuid) to authenticated;

-- the client: take an open time. True when it is theirs; false when someone else got there first.
create function public.coach_slot_book(p_slot uuid, p_link uuid) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  coach uuid;
  n integer;
begin
  select l.coach_id into coach from public.coach_links l
   where l.id = p_link and l.client_id = me and l.status = 'active';
  if coach is null then raise exception 'not_found'; end if;
  if (select count(*) from public.coach_slots s where s.link_id = p_link and s.starts_at > now()) >= 4 then
    raise exception 'too_many';
  end if;
  update public.coach_slots s set link_id = p_link, booked_at = now()
   where s.id = p_slot and s.coach_id = coach and s.link_id is null and s.starts_at > now();
  get diagnostics n = row_count;
  return n = 1;
end;
$$;
revoke all on function public.coach_slot_book(uuid, uuid) from public, anon;
grant execute on function public.coach_slot_book(uuid, uuid) to authenticated;

-- either of them: give a booked time back, so it is open again
create function public.coach_slot_free(p_slot uuid) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  n integer;
begin
  update public.coach_slots s set link_id = null, booked_at = null
   where s.id = p_slot
     and s.link_id is not null
     and (s.coach_id = me
          or exists (select 1 from public.coach_links l where l.id = s.link_id and l.client_id = me));
  get diagnostics n = row_count;
  return n = 1;
end;
$$;
revoke all on function public.coach_slot_free(uuid) from public, anon;
grant execute on function public.coach_slot_free(uuid) to authenticated;
