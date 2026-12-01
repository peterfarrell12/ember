-- Messages between a coach and a client: what a message is about, messages written now and delivered later,
-- and when each side last read the conversation.
--
--   coach_messages.ref  the thing a message is about: a meal, a session, a weigh-in, a photo, a day. Set by the
--                       sender; a small label, never a copy of the thing itself.
--   coach_outbox        a coach's messages waiting for their time. Only the coach who wrote them reads them.
--                       They are moved into the conversation by coach_outbox_flush(), which either person's app
--                       calls when it looks for new messages, so nothing here needs a scheduler.
--   coach_reads         when each person last read the conversation, so the other can see "seen".

alter table public.coach_messages add column ref jsonb;
alter table public.coach_messages
  add constraint coach_messages_ref_small check (ref is null or (jsonb_typeof(ref) = 'object' and octet_length(ref::text) <= 600));
grant insert (link_id, body, ref) on public.coach_messages to authenticated;

create table public.coach_outbox (
  id         bigint generated always as identity primary key,
  link_id    uuid not null references public.coach_links on delete cascade,
  sender     uuid not null default auth.uid() references auth.users on delete cascade,
  body       text not null check (char_length(body) between 1 and 4000),
  send_at    timestamptz not null,
  created_at timestamptz not null default now()
);
create index coach_outbox_due on public.coach_outbox (send_at);
alter table public.coach_outbox enable row level security;
create policy "outbox: the coach who wrote it reads it" on public.coach_outbox
  for select to authenticated using (sender = (select auth.uid()));
create policy "outbox: a coach writes to their own active client, for a time within three months" on public.coach_outbox
  for insert to authenticated with check (
    sender = (select auth.uid())
    and send_at > now()
    and send_at < now() + interval '92 days'
    and exists (
      select 1 from public.coach_links l
      where l.id = link_id and l.status = 'active' and l.coach_id = (select auth.uid())
    )
  );
create policy "outbox: the coach who wrote it can take it back" on public.coach_outbox
  for delete to authenticated using (sender = (select auth.uid()));
revoke all on public.coach_outbox from anon, authenticated;
grant select, delete on public.coach_outbox to authenticated;
grant insert (link_id, body, send_at) on public.coach_outbox to authenticated;

-- move what is due into the conversation, for the links the caller is on. Returns how many were delivered.
create function public.coach_outbox_flush() returns integer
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
      returning o.link_id, o.sender, o.body, o.send_at
  )
  insert into public.coach_messages (link_id, sender, body, created_at)
    select link_id, sender, body, send_at from due order by send_at;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.coach_outbox_flush() from public, anon;
grant execute on function public.coach_outbox_flush() to authenticated;

create table public.coach_reads (
  link_id uuid not null references public.coach_links on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  read_at timestamptz not null default now(),
  primary key (link_id, user_id)
);
alter table public.coach_reads enable row level security;
create policy "reads: the two people on the link" on public.coach_reads
  for select to authenticated using (
    exists (select 1 from public.coach_links l where l.id = link_id and (select auth.uid()) in (l.coach_id, l.client_id))
  );
revoke all on public.coach_reads from anon, authenticated;
grant select on public.coach_reads to authenticated;

create function public.coach_read(p_link uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.coach_links l where l.id = p_link and me in (l.coach_id, l.client_id)) then
    raise exception 'not_found';
  end if;
  insert into public.coach_reads (link_id, user_id, read_at) values (p_link, me, now())
    on conflict (link_id, user_id) do update set read_at = now();
end;
$$;
revoke all on function public.coach_read(uuid) from public, anon;
grant execute on function public.coach_read(uuid) to authenticated;
