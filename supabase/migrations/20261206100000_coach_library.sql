-- A coach's library: the guides, links and checklists they keep for their clients.
--
-- Until now everything a coach set was copied into each client's coach_assign row, which is capped in size.
-- A library with guides written in Ember would outgrow that, so it is kept once, here.
--
--   coach_items       one row an item. Only the coach reads and writes the table.
--   coach_item_sends  who an item was sent to, and what came back: opened, and finished. The coach reads the
--                     rows for their own items. A client never reads either table: their app asks
--                     coach_library_for(link), which gives the items sent to them or to everyone, and tells
--                     the coach it was opened or finished through coach_item_mark(). Opened and finished are
--                     all that comes back: no times of day beyond the first, and nothing else the client did.
--
-- Also here: a message written for later can say what it is about, like any other message.

create table public.coach_items (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null default auth.uid() references auth.users on delete cascade,
  kind       text not null check (kind in ('link', 'guide', 'list')),
  title      text not null check (char_length(title) between 1 and 80),
  body       jsonb not null default '{}'::jsonb check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 30000),
  folder     text not null default '' check (char_length(folder) <= 40),
  pos        integer not null default 0,
  to_all     boolean not null default false,
  pinned     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coach_items_coach on public.coach_items (coach_id, pos);
alter table public.coach_items enable row level security;

-- how many items the caller has: asked from the insert rule, which cannot read its own table
create function public.coach_items_count() returns bigint
  language sql stable security definer set search_path = ''
as $$
  select count(*) from public.coach_items i where i.coach_id = (select auth.uid());
$$;
revoke all on function public.coach_items_count() from public, anon;
grant execute on function public.coach_items_count() to authenticated;

create policy "items: a coach reads their own" on public.coach_items
  for select to authenticated using (coach_id = (select auth.uid()));
create policy "items: a coach adds their own, up to 300" on public.coach_items
  for insert to authenticated with check (coach_id = (select auth.uid()) and public.coach_items_count() < 300);
create policy "items: a coach changes their own" on public.coach_items
  for update to authenticated using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
create policy "items: a coach removes their own" on public.coach_items
  for delete to authenticated using (coach_id = (select auth.uid()));
revoke all on public.coach_items from anon, authenticated;
grant select, delete on public.coach_items to authenticated;
grant insert (id, kind, title, body, folder, pos, to_all, pinned) on public.coach_items to authenticated;
grant update (kind, title, body, folder, pos, to_all, pinned, updated_at) on public.coach_items to authenticated;

create table public.coach_item_sends (
  item_id   uuid not null references public.coach_items on delete cascade,
  link_id   uuid not null references public.coach_links on delete cascade,
  direct    boolean not null default true, -- sent to this client by name; false: a row made when they opened something sent to everyone
  sent_at   timestamptz not null default now(),
  opened_at timestamptz,
  done_at   timestamptz,
  primary key (item_id, link_id)
);
create index coach_item_sends_link on public.coach_item_sends (link_id);
alter table public.coach_item_sends enable row level security;
create policy "sends: a coach reads those of their own items" on public.coach_item_sends
  for select to authenticated using (
    exists (select 1 from public.coach_items i where i.id = item_id and i.coach_id = (select auth.uid()))
  );
create policy "sends: a coach sends their own item to their own client" on public.coach_item_sends
  for insert to authenticated with check (
    direct
    and opened_at is null
    and done_at is null
    and exists (select 1 from public.coach_items i where i.id = item_id and i.coach_id = (select auth.uid()))
    and exists (
      select 1 from public.coach_links l
       where l.id = link_id and l.coach_id = (select auth.uid()) and l.client_id is not null
    )
  );
create policy "sends: a coach takes back what they sent" on public.coach_item_sends
  for delete to authenticated using (
    exists (select 1 from public.coach_items i where i.id = item_id and i.coach_id = (select auth.uid()))
  );
revoke all on public.coach_item_sends from anon, authenticated;
grant select, delete on public.coach_item_sends to authenticated;
grant insert (item_id, link_id) on public.coach_item_sends to authenticated;

-- the coach: send an item to some of their own clients by name. A client who had already opened it, when it
-- went to everyone, keeps what they did.
create function public.coach_item_send(p_item uuid, p_links uuid[]) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  n integer;
begin
  if not exists (select 1 from public.coach_items i where i.id = p_item and i.coach_id = me) then
    raise exception 'not_found';
  end if;
  insert into public.coach_item_sends (item_id, link_id, direct)
    select p_item, l.id, true from public.coach_links l
     where l.id = any (p_links) and l.coach_id = me and l.client_id is not null
    on conflict (item_id, link_id) do update set direct = true;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.coach_item_send(uuid, uuid[]) from public, anon;
grant execute on function public.coach_item_send(uuid, uuid[]) to authenticated;

-- the client: what their coach has sent them, or everyone, with whether they have opened and finished each
create function public.coach_library_for(p_link uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'kind', i.kind, 'title', i.title, 'body', i.body, 'folder', i.folder, 'pinned', i.pinned,
           'opened', s.opened_at is not null, 'done', s.done_at is not null
         ) order by i.pos, i.created_at), '[]'::jsonb)
    from public.coach_links l
    join public.coach_items i on i.coach_id = l.coach_id
    left join public.coach_item_sends s on s.item_id = i.id and s.link_id = l.id
   where l.id = p_link
     and l.client_id = (select auth.uid())
     and l.status in ('active', 'paused')
     and (i.to_all or coalesce(s.direct, false));
$$;
revoke all on function public.coach_library_for(uuid) from public, anon;
grant execute on function public.coach_library_for(uuid) to authenticated;

-- the client: say an item was opened, and whether it is finished (p_done false takes "finished" back)
create function public.coach_item_mark(p_item uuid, p_link uuid, p_done boolean default null) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (
    select 1 from public.coach_links l
      join public.coach_items i on i.coach_id = l.coach_id
      left join public.coach_item_sends s on s.item_id = i.id and s.link_id = l.id
     where l.id = p_link and l.client_id = me and l.status in ('active', 'paused')
       and i.id = p_item and (i.to_all or coalesce(s.direct, false))
  ) then
    raise exception 'not_found';
  end if;
  insert into public.coach_item_sends (item_id, link_id, direct, opened_at, done_at)
    values (p_item, p_link, false, now(), case when p_done then now() end)
    on conflict (item_id, link_id) do update
      set opened_at = coalesce(public.coach_item_sends.opened_at, now()),
          done_at = case
            when p_done is null then public.coach_item_sends.done_at
            when p_done then coalesce(public.coach_item_sends.done_at, now())
            else null
          end;
end;
$$;
revoke all on function public.coach_item_mark(uuid, uuid, boolean) from public, anon;
grant execute on function public.coach_item_mark(uuid, uuid, boolean) to authenticated;

-- a message written for later can say what it is about
alter table public.coach_outbox add column ref jsonb;
alter table public.coach_outbox
  add constraint coach_outbox_ref_small check (ref is null or (jsonb_typeof(ref) = 'object' and octet_length(ref::text) <= 600));
grant insert (link_id, body, send_at, ref) on public.coach_outbox to authenticated;

create or replace function public.coach_outbox_flush() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  n integer;
begin
  if me is null then return 0; end if;
  with due as (
    delete from public.coach_outbox o
      using public.coach_links l
      where o.link_id = l.id
        and o.send_at <= now()
        and l.status = 'active'
        and me in (l.coach_id, l.client_id)
        and o.sender = l.coach_id
      returning o.link_id, o.sender, o.body, o.ref, o.send_at
  )
  insert into public.coach_messages (link_id, sender, body, ref, created_at)
    select link_id, sender, body, ref, send_at from due order by send_at;
  get diagnostics n = row_count;
  return n;
end;
$$;
