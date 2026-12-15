-- Moving to Ember, the tracker (build thread 6, "Import on real exports: the plan", approved by the owner
-- 15 December 2026: https://claude.ai/artifact/LzdiMLpxndHCzkXFgGL2Sn).
--
-- One row for each coach being moved from another coaching app, so the coach and Ember can both see how far the
-- move has got. The rules:
--   - It holds stages and counts only: which app, how many clients, programmes, meal plans and sets of targets
--     were brought in, whether the forms and welcome are set, and a short note of Ember's own. Never a client's
--     name, an email of a client's, a file or anything a client shares.
--   - How many clients were invited and how many accepted is counted from the coach's own links made since the
--     move started, and never includes the coach's link to themselves.
--   - Nobody reads the table through the API. A coach reads and writes only their own row, through the
--     coach_move_* functions; an Ember admin (ember_admins) reads every row and adds one by a coach's email
--     through the ember_move* functions, which refuse everyone else.
--   - Deleting an account removes the row (the foreign key cascades).
--
-- Everything here is new: no existing table, function or policy is changed.

create table public.coach_moves (
  coach_id uuid primary key references auth.users (id) on delete cascade,
  from_app text not null check (from_app ~ '^[a-z0-9]{2,12}$'),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- what was brought in so far, as counts
  clients integer not null default 0 check (clients between 0 and 5000),
  progs integer not null default 0 check (progs between 0 and 5000),
  plans integer not null default 0 check (plans between 0 and 5000),
  targets integer not null default 0 check (targets between 0 and 5000),
  -- the coach's forms and welcome are set (said by the coach's own app)
  kit boolean not null default false,
  -- Ember has the coach's export files (set by an admin, for a move Ember is doing with the coach)
  exports_at timestamptz,
  done_at timestamptz,
  -- an admin's own note about the move: never shown to the coach
  note text not null default '' check (char_length(note) <= 280),
  by_admin boolean not null default false
);
alter table public.coach_moves enable row level security;
revoke all on public.coach_moves from anon, authenticated;

-- A row as the app reads it. The invited and accepted counts are the coach's own links since the move started.
create function public.coach_move_json(m public.coach_moves, p_admin boolean) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'from', m.from_app,
    'started', m.started_at,
    'updated', m.updated_at,
    'clients', m.clients,
    'progs', m.progs,
    'plans', m.plans,
    'targets', m.targets,
    'kit', m.kit,
    'exports', m.exports_at is not null,
    'done', m.done_at is not null,
    'invited', (
      select count(*) from public.coach_links l
       where l.coach_id = m.coach_id and l.client_id is distinct from l.coach_id
         and l.created_at >= m.started_at - interval '1 hour'
    ),
    'accepted', (
      select count(*) from public.coach_links l
       where l.coach_id = m.coach_id and l.client_id is distinct from l.coach_id
         and l.created_at >= m.started_at - interval '1 hour' and l.accepted_at is not null
    )
  ) || case when p_admin then jsonb_build_object(
    'coach', m.coach_id,
    'email', (select u.email from auth.users u where u.id = m.coach_id),
    'note', m.note,
    'by_admin', m.by_admin
  ) else '{}'::jsonb end;
$$;
revoke all on function public.coach_move_json(public.coach_moves, boolean) from public, anon, authenticated;

-- ---------- the coach's side ----------

-- The coach's own row, or null when they are not being moved.
create function public.coach_move_mine() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select public.coach_move_json(m, false) from public.coach_moves m where m.coach_id = (select auth.uid());
$$;
revoke all on function public.coach_move_mine() from public, anon;
grant execute on function public.coach_move_mine() to authenticated;

-- The coach says which app they are leaving: the row starts, or its app changes.
create function public.coach_move_start(p_from text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.coach_moves;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_from is null or p_from !~ '^[a-z0-9]{2,12}$' then raise exception 'bad_app'; end if;
  insert into public.coach_moves (coach_id, from_app) values (me, p_from)
    on conflict (coach_id) do update set from_app = excluded.from_app, updated_at = now()
    returning * into m;
  return public.coach_move_json(m, false);
end;
$$;
revoke all on function public.coach_move_start(text) from public, anon;
grant execute on function public.coach_move_start(text) to authenticated;

-- The coach's app says what was just brought in: a kind and how many. A count only ever goes up, and nothing
-- else is said. Without a row nothing happens.
create function public.coach_move_tell(p_kind text, p_n integer) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  n integer := least(greatest(coalesce(p_n, 0), 0), 500);
  m public.coach_moves;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_kind not in ('clients', 'progs', 'plans', 'targets') then raise exception 'bad_kind'; end if;
  update public.coach_moves x set
      clients = least(x.clients + case when p_kind = 'clients' then n else 0 end, 5000),
      progs = least(x.progs + case when p_kind = 'progs' then n else 0 end, 5000),
      plans = least(x.plans + case when p_kind = 'plans' then n else 0 end, 5000),
      targets = least(x.targets + case when p_kind = 'targets' then n else 0 end, 5000),
      updated_at = now()
    where x.coach_id = me
    returning * into m;
  if not found then return null; end if;
  return public.coach_move_json(m, false);
end;
$$;
revoke all on function public.coach_move_tell(text, integer) from public, anon;
grant execute on function public.coach_move_tell(text, integer) to authenticated;

-- The coach's app says whether their forms and welcome are set, and the coach says when they have finished.
create function public.coach_move_mark(p_kit boolean, p_done boolean) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.coach_moves;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  update public.coach_moves x set
      kit = coalesce(p_kit, x.kit),
      done_at = case when p_done is null then x.done_at when p_done then coalesce(x.done_at, now()) else null end,
      updated_at = now()
    where x.coach_id = me
    returning * into m;
  if not found then return null; end if;
  return public.coach_move_json(m, false);
end;
$$;
revoke all on function public.coach_move_mark(boolean, boolean) from public, anon;
grant execute on function public.coach_move_mark(boolean, boolean) to authenticated;

-- ---------- Ember's own side ----------

-- Every coach being moved, the newest change first.
create function public.ember_moves() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  return (
    select coalesce(jsonb_agg(public.coach_move_json(m, true) order by m.done_at is not null, m.updated_at desc), '[]'::jsonb)
    from public.coach_moves m
  );
end;
$$;
revoke all on function public.ember_moves() from public, anon;
grant execute on function public.ember_moves() to authenticated;

-- An admin starts a row for a coach, by the email of the coach's Ember account.
create function public.ember_move_add(p_email text, p_from text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  who uuid;
  m public.coach_moves;
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  if p_from is null or p_from !~ '^[a-z0-9]{2,12}$' then raise exception 'bad_app'; end if;
  select u.id into who from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, ''))) limit 1;
  if who is null then raise exception 'no_account'; end if;
  insert into public.coach_moves (coach_id, from_app, by_admin) values (who, p_from, true)
    on conflict (coach_id) do update set from_app = excluded.from_app, updated_at = now()
    returning * into m;
  return public.coach_move_json(m, true);
end;
$$;
revoke all on function public.ember_move_add(text, text) from public, anon;
grant execute on function public.ember_move_add(text, text) to authenticated;

-- An admin marks the exports as received, the move as done, or writes a note. A key left out is left alone.
create function public.ember_move_set(p_coach uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  m public.coach_moves;
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  update public.coach_moves x set
      exports_at = case when not (p ? 'exports') then x.exports_at
                        when (p ->> 'exports')::boolean then coalesce(x.exports_at, now()) else null end,
      done_at = case when not (p ? 'done') then x.done_at
                     when (p ->> 'done')::boolean then coalesce(x.done_at, now()) else null end,
      note = case when p ? 'note' then left(btrim(coalesce(p ->> 'note', '')), 280) else x.note end,
      updated_at = now()
    where x.coach_id = p_coach
    returning * into m;
  if not found then raise exception 'not_found'; end if;
  return public.coach_move_json(m, true);
end;
$$;
revoke all on function public.ember_move_set(uuid, jsonb) from public, anon;
grant execute on function public.ember_move_set(uuid, jsonb) to authenticated;

-- An admin takes a coach off the list. Nothing of the coach's own is touched.
create function public.ember_move_drop(p_coach uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  delete from public.coach_moves x where x.coach_id = p_coach;
end;
$$;
revoke all on function public.ember_move_drop(uuid) from public, anon;
grant execute on function public.ember_move_drop(uuid) to authenticated;
