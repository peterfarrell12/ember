-- A client's booked call stays with them until it is over.
--
-- coach_slots_for gave a client only times still to come, so a call left their app the moment it started: someone
-- a minute late, or whose phone reloaded during the call, had no Join button. A time they hold is now given until
-- its minutes are up. An open time is still given only while it can be booked. Nothing else about it changed.
create or replace function public.coach_slots_for(p_link uuid)
  returns table (id uuid, starts_at timestamptz, mins integer, label text, mine boolean)
  language sql stable security definer set search_path = ''
as $$
  select s.id, s.starts_at, s.mins, s.label, s.link_id is not null as mine
    from public.coach_slots s
    join public.coach_links l on l.id = p_link
   where l.client_id = (select auth.uid())
     and l.status = 'active'
     and s.coach_id = l.coach_id
     and (s.starts_at > now()
          or (s.link_id = p_link and s.starts_at + make_interval(mins => s.mins) > now()))
     and (s.link_id is null or s.link_id = p_link)
   order by s.starts_at
   limit 120;
$$;
revoke all on function public.coach_slots_for(uuid) from public, anon;
grant execute on function public.coach_slots_for(uuid) to authenticated;
