-- Push on phones (build thread 7, owner's approval 15 December 2026 of "Push on phones: the plan",
-- https://claude.ai/artifact/JsxLEuTvLQHws3jtYsKuLA).
--
-- Two things:
--   push_kind_list  the kinds of notification, one row each. push_kinds() reads it, so a thread that adds a kind
--                   writes one line in its own migration instead of the whole list again (two threads that each
--                   rewrote the list would drop each other's kinds):
--                     insert into public.push_kind_list (k, who) values ('sale_call', 'coach') on conflict do nothing;
--                   and one line in PUSH_COACH, PUSH_CLIENT, PUSH_OWN or PUSH_ADMIN in web/src/app/push.js.
--                   web/test/push.test.mjs fails while the two disagree.
--   group           a group chat's message, to the coach and to each member who has joined, except whoever wrote
--                   it. It says the group's name and "New message": never who wrote it and never the words, even
--                   with "Show what a message says" on, because the words are another member's. One a group while
--                   unread: the key carries when the person last opened that group, so nothing more is queued for it
--                   until they open it again. A muted member gets nothing; a journey has no messages.

create table public.push_kind_list (
  k   text primary key check (k ~ '^[a-z_]{2,20}$'),
  who text not null default 'coach' check (who in ('coach', 'client', 'both', 'own', 'admin'))
);
alter table public.push_kind_list enable row level security;
-- no policy: nobody reads or writes it through the API
revoke all on public.push_kind_list from anon, authenticated;

-- every kind there is today, whatever migrations have run before this one (an older list keeps its kinds)
insert into public.push_kind_list (k)
  select x from unnest(public.push_kinds()) x
  on conflict do nothing;
insert into public.push_kind_list (k, who) values
  ('msg', 'both'), ('checkin', 'coach'), ('cklate', 'coach'), ('call', 'coach'), ('callsoon', 'both'),
  ('lead', 'coach'), ('joined', 'coach'), ('pay', 'coach'), ('later', 'coach'), ('alert', 'coach'),
  ('ckdue', 'client'), ('challenge', 'own'), ('group', 'both'), ('aiwarn', 'admin'), ('plan', 'coach')
  on conflict (k) do update set who = excluded.who;

create or replace function public.push_kinds() returns text[]
  language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(k order by k), '{}') from public.push_kind_list;
$$;

-- ---------- a group chat's message ----------
create function public.push_on_group_post() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  g public.coach_groups;
  due timestamptz := greatest(now(), new.at);
  m record;
begin
  select * into g from public.coach_groups x where x.id = new.group_id;
  if g.id is null or g.kind <> 'chat' then return new; end if;
  if new.author <> g.coach_id then
    perform public.push_add(g.coach_id, 'group',
                            'grp:' || g.id || ':' || floor(extract(epoch from coalesce(g.coach_seen_at, g.created_at))),
                            left(g.name, 40), 'New message', 'gc:' || g.id, 'grp:' || g.id, due);
  end if;
  for m in
    select l.client_id, coalesce(s.seen_at, mb.joined_at, mb.asked_at) as seen
      from public.coach_group_members mb
      join public.coach_links l on l.id = mb.link_id
      left join public.coach_group_seen s on s.group_id = mb.group_id and s.link_id = mb.link_id
     where mb.group_id = g.id and mb.state = 'joined' and not mb.muted
       and l.status in ('active', 'paused') and l.client_id is not null and l.client_id <> new.author
  loop
    perform public.push_add(m.client_id, 'group', 'grp:' || g.id || ':' || floor(extract(epoch from m.seen)),
                            left(g.name, 40), 'New message', 'gm:' || g.id, 'grp:' || g.id, due);
  end loop;
  return new;
exception when others then
  raise warning 'push_on_group_post: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_group_post after insert on public.coach_group_posts
  for each row execute function public.push_on_group_post();

-- a message taken down before its notification went (one posted for later, or held by quiet hours): the
-- notification it queued goes with it, unless a later message in the group still stands
create function public.push_off_group_post() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.push_queue q
   where q.sent_at is null and q.kind = 'group' and q.key like 'grp:' || old.group_id || ':%'
     and q.created_at >= old.created_at
     and not exists (select 1 from public.coach_group_posts p
                      where p.group_id = old.group_id and p.id > old.id);
  return old;
exception when others then
  raise warning 'push_off_group_post: %', sqlerrm;
  return old;
end;
$$;
create trigger push_off_group_post after delete on public.coach_group_posts
  for each row execute function public.push_off_group_post();
