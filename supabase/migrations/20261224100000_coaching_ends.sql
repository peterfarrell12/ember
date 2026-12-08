-- How coaching ends (owner's approval, 8 December 2026, of "Ending the coaching: the plan").
--
-- The coach ends the coaching; a client can always stop sharing, or delete their account. This file adds what
-- the coach needs to know about either: who ended a link and when sharing stopped, a notification when a client
-- stops sharing or deletes their account, and a short record of the people a coach used to coach.
--
-- Nothing here gives a coach anything of a client's: a former client's record is the name the coach knew them
-- by and two dates.

alter table public.coach_links
  add column if not exists paused_at timestamptz,
  add column if not exists ended_by text check (ended_by in ('coach', 'client'));

-- ---------- the people a coach used to coach ----------
create table if not exists public.coach_former (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null references auth.users on delete cascade,
  link_id    uuid not null unique,
  name       text not null default '' check (char_length(name) <= 40),
  started_at timestamptz,
  ended_at   timestamptz not null default now(),
  -- who ended it: the coach, the client, or the client's account was deleted
  why        text not null check (why in ('coach', 'client', 'deleted'))
);
create index if not exists coach_former_coach on public.coach_former (coach_id, ended_at desc);
alter table public.coach_former enable row level security;
-- the coach reads their own list and may delete a record; only the database writes one
create policy "former clients: the coach's own" on public.coach_former
  for select to authenticated using ((select auth.uid()) = coach_id);
create policy "former clients: the coach deletes a record" on public.coach_former
  for delete to authenticated using ((select auth.uid()) = coach_id);
revoke all on public.coach_former from anon, authenticated;
grant select, delete on public.coach_former to authenticated;

-- ---------- changing a link ----------
-- As before, with who ended it and when sharing stopped written down. The client may change what is shared,
-- pause, resume or end it; the coach may end it. (The app no longer offers a client "end": they stop sharing,
-- and the coach ends the coaching. The database still allows it, so nobody can be held on a link.)
create or replace function public.coach_link_update(p_link uuid, p_action text, p_share jsonb default null) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  found public.coach_links;
begin
  select * into found from public.coach_links l where l.id = p_link for update;
  if found.id is null or me is null or me not in (found.coach_id, coalesce(found.client_id, found.coach_id)) then
    raise exception 'not_found';
  end if;
  if found.status = 'ended' then raise exception 'ended'; end if;
  if p_action = 'end' then
    update public.coach_links l set status = 'ended', ended_at = now(),
      ended_by = case when me = found.coach_id then 'coach' else 'client' end
      where l.id = p_link;
    delete from public.coach_status s where s.link_id = p_link;
    delete from public.coach_assign a where a.link_id = p_link;
  elsif me = found.client_id and p_action = 'share' and found.status in ('active', 'paused') then
    update public.coach_links l set share = public.coach_share_clean(coalesce(p_share, '{}'::jsonb)) where l.id = p_link;
    delete from public.coach_status s where s.link_id = p_link; -- the app sends a fresh copy cut to the new choice
  elsif me = found.client_id and p_action = 'pause' and found.status = 'active' then
    update public.coach_links l set status = 'paused', paused_at = now() where l.id = p_link;
    delete from public.coach_status s where s.link_id = p_link;
  elsif me = found.client_id and p_action = 'resume' and found.status = 'paused' then
    update public.coach_links l set status = 'active', paused_at = null where l.id = p_link;
  else
    raise exception 'not_allowed';
  end if;
end;
$$;

-- ---------- the coach is told, and keeps a record ----------
-- A client stops sharing, or the coaching ends: one notification to the coach (never when the coach did it),
-- and a line in their former clients when it ended. It says a first name and what happened, nothing else.
create or replace function public.coach_links_on_part() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'paused' and old.status = 'active' then
    perform public.push_add(new.coach_id, 'joined', 'left:' || new.id || ':' || extract(epoch from now())::bigint,
                            public.push_first(new.client_name), 'Stopped sharing with you', 'c:' || new.id, 'c:' || new.id);
  elsif new.status = 'ended' and old.status in ('active', 'paused') then
    insert into public.coach_former (coach_id, link_id, name, started_at, ended_at, why)
      values (new.coach_id, new.id, new.client_name, new.accepted_at, coalesce(new.ended_at, now()),
              coalesce(new.ended_by, 'client'))
      on conflict (link_id) do nothing;
    if new.ended_by is distinct from 'coach' then
      perform public.push_add(new.coach_id, 'joined', 'gone:' || new.id, public.push_first(new.client_name),
                              'Ended their coaching with you', 'former', 'c:' || new.id);
    end if;
  end if;
  return new;
exception when others then
  raise warning 'coach_links_on_part: %', sqlerrm;
  return new;
end;
$$;
drop trigger if exists coach_links_on_part on public.coach_links;
create trigger coach_links_on_part after update of status on public.coach_links
  for each row execute function public.coach_links_on_part();

-- A client's account is deleted: their links go with it. The coach is told and keeps the same short record.
-- (When it is the coach's own account going, there is nobody to tell and nothing to keep.)
create or replace function public.coach_links_on_gone() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if old.status not in ('active', 'paused') or old.client_id is null then return old; end if;
  if not exists (select 1 from auth.users u where u.id = old.coach_id) then return old; end if;
  insert into public.coach_former (coach_id, link_id, name, started_at, ended_at, why)
    values (old.coach_id, old.id, old.client_name, old.accepted_at, now(), 'deleted')
    on conflict (link_id) do nothing;
  perform public.push_add(old.coach_id, 'joined', 'gone:' || old.id, public.push_first(old.client_name),
                          'Deleted their Ember account', 'former', 'c:' || old.id);
  return old;
exception when others then
  raise warning 'coach_links_on_gone: %', sqlerrm;
  return old;
end;
$$;
drop trigger if exists coach_links_on_gone on public.coach_links;
create trigger coach_links_on_gone after delete on public.coach_links
  for each row execute function public.coach_links_on_gone();

revoke all on function public.coach_links_on_part() from public, anon, authenticated;
revoke all on function public.coach_links_on_gone() from public, anon, authenticated;
