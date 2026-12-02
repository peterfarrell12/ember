-- The conversation between a coach and a client, made to feel like a phone's messages:
--
--   coach_reactions  one small reaction a person leaves on a message (a heart, a thumbs up...). Read by the
--                    two people on the link; written only through coach_react(), which checks the caller is
--                    one of them.
--   coach_typing     when a person last typed in a conversation. Nobody reads it through the API: the other
--                    person's app is told "typing" or not by coach_peek().
--   coach_peek()     what an open conversation needs, in one call every couple of seconds: is the other person
--                    typing, when did they last read, and the reactions on the conversation.

create table public.coach_reactions (
  message_id bigint not null references public.coach_messages on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  kind       text not null check (kind in ('heart', 'up', 'flame', 'tick', 'q')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.coach_reactions enable row level security;
create policy "reactions: the two people on the link" on public.coach_reactions
  for select to authenticated using (
    exists (
      select 1 from public.coach_messages m
        join public.coach_links l on l.id = m.link_id
       where m.id = message_id and (select auth.uid()) in (l.coach_id, l.client_id)
    )
  );
revoke all on public.coach_reactions from anon, authenticated;
grant select on public.coach_reactions to authenticated;

create table public.coach_typing (
  link_id uuid not null references public.coach_links on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  at      timestamptz not null default now(),
  primary key (link_id, user_id)
);
alter table public.coach_typing enable row level security;
revoke all on public.coach_typing from anon, authenticated;

-- leave a reaction on a message in a conversation the caller is in; an empty kind takes it back
create function public.coach_react(p_message bigint, p_kind text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (
    select 1 from public.coach_messages m
      join public.coach_links l on l.id = m.link_id
     where m.id = p_message and l.status = 'active' and me in (l.coach_id, l.client_id)
  ) then
    raise exception 'not_found';
  end if;
  if coalesce(p_kind, '') = '' then
    delete from public.coach_reactions where message_id = p_message and user_id = me;
  else
    insert into public.coach_reactions (message_id, user_id, kind) values (p_message, me, p_kind)
      on conflict (message_id, user_id) do update set kind = excluded.kind, created_at = now();
  end if;
end;
$$;
revoke all on function public.coach_react(bigint, text) from public, anon;
grant execute on function public.coach_react(bigint, text) to authenticated;

-- an open conversation asks this every couple of seconds. p_typing says the caller is typing now.
create function public.coach_peek(p_link uuid, p_typing boolean default false) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.coach_links l where l.id = p_link and me in (l.coach_id, l.client_id)) then
    raise exception 'not_found';
  end if;
  if p_typing then
    insert into public.coach_typing (link_id, user_id, at) values (p_link, me, now())
      on conflict (link_id, user_id) do update set at = now();
  end if;
  return jsonb_build_object(
    'typing', exists (
      select 1 from public.coach_typing t
       where t.link_id = p_link and t.user_id <> me and t.at > now() - interval '6 seconds'
    ),
    'read', coalesce((
      select floor(extract(epoch from r.read_at) * 1000)
        from public.coach_reads r where r.link_id = p_link and r.user_id <> me
    ), 0),
    'rx', coalesce((
      select jsonb_agg(jsonb_build_array(x.message_id, x.user_id = me, x.kind))
        from public.coach_reactions x
        join public.coach_messages m on m.id = x.message_id
       where m.link_id = p_link
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.coach_peek(uuid, boolean) from public, anon;
grant execute on function public.coach_peek(uuid, boolean) to authenticated;
