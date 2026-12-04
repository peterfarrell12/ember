-- A new client's welcome, from the server (coach onboarding round 2, owner's approval 3 December 2026).
--
-- Until now the welcome message, the consultation form, the check-in and the starting package were sent by the
-- coach's own app the first time it saw a new client, so someone who accepted an invitation saw nothing from
-- their coach until the coach next opened Ember. Now the coach's app keeps a copy of what every new client
-- gets (the "starter kit": the same parts it would send itself, in the coach's own words) and coach_accept
-- hands it over in the same moment the client accepts.
--
-- The rules:
--   * the kit is the coach's own: only they write it (coach_starter_save), nobody reads it through the API
--   * it holds what the coach set for new clients and nothing about any client
--   * handing it over follows coach_may_send, as sending by hand does
--   * a kit that cannot be applied never stops the client from accepting; the coach's app then sends it
--     itself as before (coach_links.welcomed_at stays empty)
--
-- Also here: who an invitation is from, for the sign-in screen someone reaches by an invite link before they
-- have an account (coach_invite_peek). It gives the coach's display name and the photo from their page, the
-- two things the coach chose to show people, for an invitation still waiting, and nothing else.

create table public.coach_starter (
  coach_id   uuid primary key references auth.users on delete cascade,
  kit        jsonb not null default '{}'::jsonb check (octet_length(kit::text) <= 400000),
  updated_at timestamptz not null default now()
);
alter table public.coach_starter enable row level security;
-- no policies: read and written only through the functions below

alter table public.coach_links add column welcomed_at timestamptz;

-- The coach's app saves what each new client gets. { parts: { msg, hours, consult, checkin, vault, recipes,
-- menu, brand }, pkg: { when: 'now' | 'mon', chain: [{ id, off }], iids: [item ids] } }
create function public.coach_starter_save(p_kit jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  k text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_kit is null or jsonb_typeof(p_kit) <> 'object' then raise exception 'not_allowed'; end if;
  if octet_length(p_kit::text) > 400000 then raise exception 'too_large'; end if;
  if p_kit ? 'parts' then
    if jsonb_typeof(p_kit -> 'parts') <> 'object' then raise exception 'not_allowed'; end if;
    for k in select jsonb_object_keys(p_kit -> 'parts') loop
      if k !~ '^[a-z]{1,12}$' or jsonb_typeof(p_kit -> 'parts' -> k) <> 'object' then raise exception 'not_allowed'; end if;
    end loop;
  end if;
  insert into public.coach_starter (coach_id, kit, updated_at) values (me, p_kit, now())
    on conflict (coach_id) do update set kit = excluded.kit, updated_at = now();
end;
$$;
revoke all on function public.coach_starter_save(jsonb) from public, anon;
grant execute on function public.coach_starter_save(jsonb) to authenticated;

-- Hand the kit to one newly accepted link. Internal: called by coach_accept only.
create function public.coach_starter_apply(p_link uuid) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
  kit jsonb;
  parts jsonb := '{}'::jsonb;
  k text;
  v jsonb;
  stamp bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  day date := (now() at time zone 'Europe/Dublin')::date;
  base date;
  step jsonb;
  merged jsonb;
begin
  select * into l from public.coach_links x where x.id = p_link and x.status = 'active' and x.welcomed_at is null;
  if l.id is null then return false; end if;
  select s.kit into kit from public.coach_starter s where s.coach_id = l.coach_id;
  if kit is null or not public.coach_may_send(l.coach_id) then return false; end if;

  if jsonb_typeof(kit -> 'parts') = 'object' then
    for k, v in select * from jsonb_each(kit -> 'parts') loop
      if k !~ '^[a-z]{1,12}$' or jsonb_typeof(v) <> 'object' then continue; end if;
      if k = 'msg' then v := v || jsonb_build_object('d', to_char(day, 'YYYY-MM-DD')); end if;
      parts := parts || jsonb_build_object(k, v || jsonb_build_object('v', stamp));
    end loop;
  end if;
  if parts <> '{}'::jsonb then
    select coalesce((select a.data from public.coach_assign a where a.link_id = p_link), '{}'::jsonb) || parts into merged;
    if octet_length(merged::text) > 600000 then return false; end if;
    insert into public.coach_assign (link_id, data, updated_at) values (p_link, merged, now())
      on conflict (link_id) do update set data = excluded.data, updated_at = now();
  end if;

  -- the starting package, and any that follow it, each from its own day; then the lessons its steps name
  if jsonb_typeof(kit -> 'pkg') = 'object' then
    base := case when kit -> 'pkg' ->> 'when' = 'mon'
                 then day + (8 - extract(isodow from day)::int)
                 else day end;
    if jsonb_typeof(kit -> 'pkg' -> 'chain') = 'array' then
      for step in select * from jsonb_array_elements(kit -> 'pkg' -> 'chain') limit 5 loop
        if (step ->> 'id') !~ '^[0-9a-f-]{36}$' or (step ->> 'off') !~ '^\d{1,4}$' then continue; end if;
        insert into public.coach_item_sends (item_id, link_id, direct, start_on)
          select i.id, p_link, true, base + (step ->> 'off')::int
            from public.coach_items i
           where i.id = (step ->> 'id')::uuid and i.coach_id = l.coach_id and i.kind = 'package'
          on conflict (item_id, link_id) do nothing;
      end loop;
    end if;
    if jsonb_typeof(kit -> 'pkg' -> 'iids') = 'array' then
      insert into public.coach_item_sends (item_id, link_id, direct)
        select i.id, p_link, true
          from public.coach_items i
         where i.coach_id = l.coach_id and not i.to_all
           and i.id::text in (select jsonb_array_elements_text(kit -> 'pkg' -> 'iids') limit 200)
        on conflict (item_id, link_id) do nothing;
    end if;
  end if;

  update public.coach_links x set welcomed_at = now() where x.id = p_link;
  return true;
end;
$$;
revoke all on function public.coach_starter_apply(uuid) from public, anon, authenticated;

-- Accepting: as before (20261209100000_coach_plans.sql), and the coach's starter kit arrives with it.
create or replace function public.coach_accept(p_code text, p_name text, p_share jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  found public.coach_links;
  lim integer;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into found from public.coach_links l where l.code = upper(btrim(p_code)) and l.status = 'invited' for update;
  if found.id is null then raise exception 'not_found'; end if;
  if found.coach_id = me then raise exception 'own_invite'; end if;
  if exists (select 1 from public.coach_links l where l.client_id = me and l.status in ('active', 'paused')) then
    raise exception 'already_coached';
  end if;
  lim := public.coach_client_limit(found.coach_id);
  if lim is not null and (
    select count(*) from public.coach_links l
     where l.coach_id = found.coach_id and l.status in ('active', 'paused')
  ) >= lim then
    raise exception 'coach_full';
  end if;
  update public.coach_links l set
    client_id = me, status = 'active', accepted_at = now(),
    client_name = left(coalesce(nullif(btrim(p_name), ''), l.client_name, ''), 40),
    share = public.coach_share_clean(coalesce(p_share, '{}'::jsonb))
    where l.id = found.id;
  insert into public.coach_assign (link_id) values (found.id) on conflict do nothing;
  -- the welcome: never a reason for accepting to fail
  begin
    perform public.coach_starter_apply(found.id);
  exception when others then
    null;
  end;
  return found.id;
end;
$$;

-- Who an invitation is from, before signing in: the coach's display name and the photo on their page.
create function public.coach_invite_peek(p_code text) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('coach_name', l.coach_name, 'photo', coalesce(p.photo, ''))
    from public.coach_links l
    left join public.coach_pages p on p.coach_id = l.coach_id
   where l.code = upper(btrim(p_code)) and l.status = 'invited' and char_length(btrim(p_code)) between 6 and 12;
$$;
revoke all on function public.coach_invite_peek(text) from public;
grant execute on function public.coach_invite_peek(text) to anon, authenticated;
