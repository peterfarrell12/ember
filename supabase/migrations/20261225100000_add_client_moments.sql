-- Adding a client in one screen, and new moments for automations (Cillian's feedback of 8 December 2026,
-- pieces C8 and C13; Peter approved the feedback build the same day).
--
-- C8. When a coach adds a client they can choose, for that one person, the day their check-in is due, a programme
-- (offered to them, as a programme always is), a package (or none), and a request for start photos and
-- measurements. Those choices are kept with the invitation in coach_invite_starts, which only the coach reads,
-- and coach_starter_apply hands them over with the starter kit in the moment the client accepts, so nothing
-- arrives twice or not at all. A choice the coach did not make falls back to the kit, exactly as before.
--
-- C13. Three new occasions for a rule: their birthday (read only from the date of birth they gave in their
-- consultation, which the coach already reads), the first meal they log (only where they share food) and a
-- personal best (only where they share training); and a new act, "Remind me" (coach), whose words go to the
-- coach's own To do and never to the client. A note is never sent by the server: it waits until the coach marks
-- it done, so it always asks first.

-- ---------- C13: the rules ----------
alter table public.coach_rules drop constraint if exists coach_rules_kind_check;
alter table public.coach_rules add constraint coach_rules_kind_check check (kind in (
  'joined', 'quiet', 'due', 'late', 'answered', 'streak', 'progend', 'phaseend', 'nophoto', 'noweigh', 'logdrop',
  'birthday', 'firstmeal', 'pb'));
alter table public.coach_rules drop constraint if exists coach_rules_act_check;
alter table public.coach_rules add constraint coach_rules_act_check check (act in (
  'msg', 'remind', 'photos', 'form', 'habit', 'item', 'draft', 'coach'));
alter table public.coach_rules add constraint coach_rules_note_asks check (act <> 'coach' or ask);

-- As in 20261209130000_coach_automations.sql, with "Remind me": marked done and nothing sent.
create or replace function public.coach_rule_do(p_run bigint, p_body text, p_auto boolean) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  run public.coach_rule_runs;
  rule public.coach_rules;
  lnk public.coach_links;
  words text;
  ref jsonb;
  cur jsonb;
  item public.coach_items;
  part text;
begin
  select * into run from public.coach_rule_runs r where r.id = p_run for update;
  if not found then raise exception 'not_found'; end if;
  if run.state not in ('pending', 'queued') then return run.state; end if;
  -- Ember AI's draft is sent only by the coach, never by the server; a note to the coach is only marked done by them
  if p_auto and run.act in ('draft', 'coach') then return run.state; end if;
  select * into rule from public.coach_rules r where r.id = run.rule_id;
  select * into lnk from public.coach_links l where l.id = run.link_id;
  if lnk.id is null or lnk.status <> 'active' or lnk.coach_id <> run.coach_id or lnk.client_id is null then
    update public.coach_rule_runs set state = 'gone', done_at = now() where id = p_run;
    return 'gone';
  end if;
  if p_auto and lnk.auto_mute then
    update public.coach_rule_runs set state = 'muted', done_at = now() where id = p_run;
    return 'muted';
  end if;
  -- a rule that sets up something new (a form, a habit, a library item) follows the same rule as the coach
  -- doing it by hand (coach_assign_put and coach_item_send in 20261209100000_coach_plans.sql): not once the
  -- coach's plan has lapsed past its days of grace. Messages and reminders are never stopped.
  if run.act in ('form', 'habit', 'item') and not public.coach_may_send(run.coach_id) then
    update public.coach_rule_runs set state = 'failed', done_at = now() where id = p_run;
    return 'failed';
  end if;
  words := btrim(coalesce(p_body, run.body));
  if char_length(words) > 4000 then raise exception 'too_large'; end if;
  if words = '' and run.act in ('msg', 'remind', 'draft') then raise exception 'empty'; end if;
  update public.coach_rule_runs set state = 'sent', done_at = now(), body = words, auto = p_auto where id = p_run;
  -- "Remind me": the coach's own note, done when they say so; nothing reaches the client
  if run.act = 'coach' then return 'sent'; end if;
  ref := jsonb_build_object('k', 'auto') || case when p_auto then '{"a": 1}'::jsonb else '{}'::jsonb end;

  if run.act = 'remind' then
    perform public.coach_assign_merge(lnk.id, 'nudge', jsonb_build_object('t', left(words, 600), 'k', run.kind, 'id', run.id::text));
  elsif run.act = 'photos' then
    perform public.coach_assign_merge(lnk.id, 'photos', jsonb_build_object('t', left(words, 600), 'id', run.id::text));
  elsif run.act = 'form' then
    part := rule.arg ->> 'fk';
    if part not in ('checkin', 'consult', 'self') or jsonb_typeof(rule.arg -> 'form') <> 'object' then raise exception 'not_allowed'; end if;
    perform public.coach_assign_merge(lnk.id, part, jsonb_build_object(
      'form', rule.arg -> 'form',
      'wd', coalesce((rule.arg ->> 'wd')::int, 0),
      'every', coalesce((rule.arg ->> 'every')::int, 1)));
  elsif run.act = 'habit' then
    if jsonb_typeof(rule.arg -> 'h') <> 'object' or coalesce(rule.arg -> 'h' ->> 'id', '') = '' then raise exception 'not_allowed'; end if;
    cur := coalesce((select a.data -> 'habits' -> 'list' from public.coach_assign a where a.link_id = lnk.id), '[]'::jsonb);
    if jsonb_typeof(cur) <> 'array' then cur := '[]'::jsonb; end if;
    -- added once, and the list stays at twenty as the coach's own screen keeps it
    if not exists (select 1 from jsonb_array_elements(cur) x where x ->> 'id' = rule.arg -> 'h' ->> 'id') and jsonb_array_length(cur) < 20 then
      perform public.coach_assign_merge(lnk.id, 'habits', jsonb_build_object('list', cur || jsonb_build_array(rule.arg -> 'h')));
    end if;
  elsif run.act = 'item' then
    select * into item from public.coach_items i where i.id = (rule.arg ->> 'item')::uuid and i.coach_id = run.coach_id;
    if item.id is null then
      update public.coach_rule_runs set state = 'failed' where id = p_run;
      return 'failed';
    end if;
    insert into public.coach_item_sends (item_id, link_id, direct) values (item.id, lnk.id, true)
      on conflict (item_id, link_id) do update set direct = true;
    ref := jsonb_build_object('k', 'item', 'id', item.id::text, 'n', left(item.title, 80))
      || case when p_auto then '{"a": 1}'::jsonb else '{}'::jsonb end;
  end if;

  -- every act says something in the conversation when it has words: the reason for what was set
  if words <> '' then
    insert into public.coach_messages (link_id, sender, body, ref) values (lnk.id, run.coach_id, words, ref);
  end if;
  return 'sent';
end;
$$;
revoke all on function public.coach_rule_do(bigint, text, boolean) from public, anon, authenticated;


-- ---------- C8: what a coach chose for one client when adding them ----------
create table public.coach_invite_starts (
  link_id    uuid primary key references public.coach_links on delete cascade,
  coach_id   uuid not null references auth.users on delete cascade,
  start      jsonb not null default '{}'::jsonb check (jsonb_typeof(start) = 'object' and octet_length(start::text) <= 200000),
  updated_at timestamptz not null default now()
);
alter table public.coach_invite_starts enable row level security;
create policy "invite starts: a coach reads their own" on public.coach_invite_starts
  for select to authenticated using (coach_id = (select auth.uid()));
revoke all on public.coach_invite_starts from anon, authenticated;
grant select on public.coach_invite_starts to authenticated;

-- The coach saves (or clears, with '{}') what one invitation of theirs brings with it. Only while it waits.
-- { wd: 0..6, prog: { p: programme, on?: day }, pkg: { when, chain, iids } | "none", upd: { what: [..], why } }
create function public.coach_invite_start(p_link uuid, p_start jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  k text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.coach_links l where l.id = p_link and l.coach_id = me and l.status = 'invited') then
    raise exception 'not_found';
  end if;
  if p_start is null or jsonb_typeof(p_start) <> 'object' then raise exception 'not_allowed'; end if;
  if octet_length(p_start::text) > 200000 then raise exception 'too_large'; end if;
  for k in select jsonb_object_keys(p_start) loop
    if k not in ('wd', 'prog', 'pkg', 'upd') then raise exception 'not_allowed'; end if;
  end loop;
  if p_start ? 'wd' and coalesce(p_start ->> 'wd', '') !~ '^[0-6]$' then raise exception 'not_allowed'; end if;
  if p_start ? 'prog' and jsonb_typeof(p_start -> 'prog' -> 'p') is distinct from 'object' then
    raise exception 'not_allowed';
  end if;
  if p_start ? 'pkg' and jsonb_typeof(p_start -> 'pkg') <> 'object' and p_start ->> 'pkg' is distinct from 'none' then
    raise exception 'not_allowed';
  end if;
  if p_start ? 'upd' and (jsonb_typeof(p_start -> 'upd' -> 'what') is distinct from 'array'
      or exists (select 1 from jsonb_array_elements_text(p_start -> 'upd' -> 'what') w where w not in ('photo', 'meas', 'weigh'))) then
    raise exception 'not_allowed';
  end if;
  if p_start = '{}'::jsonb then
    delete from public.coach_invite_starts s where s.link_id = p_link;
  else
    insert into public.coach_invite_starts (link_id, coach_id, start, updated_at) values (p_link, me, p_start, now())
      on conflict (link_id) do update set start = excluded.start, updated_at = now();
  end if;
end;
$$;
revoke all on function public.coach_invite_start(uuid, jsonb) from public, anon;
grant execute on function public.coach_invite_start(uuid, jsonb) to authenticated;

-- As in 20261214100000_coach_starter_kit.sql, with this client's own choices laid over the kit.
create or replace function public.coach_starter_apply(p_link uuid) returns boolean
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
  st jsonb;
  pk jsonb;
begin
  select * into l from public.coach_links x where x.id = p_link and x.status = 'active' and x.welcomed_at is null;
  if l.id is null then return false; end if;
  select s.kit into kit from public.coach_starter s where s.coach_id = l.coach_id;
  -- what the coach chose for this one client when they added them (coach_invite_start), over the kit
  select s.start into st from public.coach_invite_starts s where s.link_id = p_link;
  if (kit is null and st is null) or not public.coach_may_send(l.coach_id) then return false; end if;
  kit := coalesce(kit, '{}'::jsonb);
  st := coalesce(st, '{}'::jsonb);

  if jsonb_typeof(kit -> 'parts') = 'object' then
    for k, v in select * from jsonb_each(kit -> 'parts') loop
      if k !~ '^[a-z]{1,12}$' or jsonb_typeof(v) <> 'object' then continue; end if;
      if k = 'msg' then v := v || jsonb_build_object('d', to_char(day, 'YYYY-MM-DD')); end if;
      parts := parts || jsonb_build_object(k, v || jsonb_build_object('v', stamp));
    end loop;
  end if;
  -- this client's own check-in day, programme (an offer, as always) and request for start photos
  if parts ? 'checkin' and (st ->> 'wd') ~ '^[0-6]$' then
    parts := jsonb_set(parts, '{checkin,wd}', to_jsonb((st ->> 'wd')::int));
  end if;
  if jsonb_typeof(st -> 'prog') = 'object' and jsonb_typeof(st -> 'prog' -> 'p') = 'object' then
    parts := parts || jsonb_build_object('prog', (st -> 'prog') || jsonb_build_object('v', stamp));
  end if;
  if jsonb_typeof(st -> 'upd') = 'object' and jsonb_typeof(st -> 'upd' -> 'what') = 'array' then
    parts := parts || jsonb_build_object('upd', jsonb_build_object(
      'what', st -> 'upd' -> 'what', 'why', left(coalesce(st -> 'upd' ->> 'why', ''), 120),
      'd', to_char(day, 'YYYY-MM-DD'), 'v', stamp));
  end if;
  if parts <> '{}'::jsonb then
    select coalesce((select a.data from public.coach_assign a where a.link_id = p_link), '{}'::jsonb) || parts into merged;
    if octet_length(merged::text) > 600000 then return false; end if;
    insert into public.coach_assign (link_id, data, updated_at) values (p_link, merged, now())
      on conflict (link_id) do update set data = excluded.data, updated_at = now();
  end if;

  -- the starting package, and any that follow it, each from its own day; then the lessons its steps name
  -- the package: the one chosen for this client, none if they chose none, else the kit's
  pk := case when st ? 'pkg' then case when jsonb_typeof(st -> 'pkg') = 'object' then st -> 'pkg' end else kit -> 'pkg' end;
  if jsonb_typeof(pk) = 'object' then
    base := case when pk ->> 'when' = 'mon'
                 then day + (8 - extract(isodow from day)::int)
                 else day end;
    if jsonb_typeof(pk -> 'chain') = 'array' then
      for step in select * from jsonb_array_elements(pk -> 'chain') limit 5 loop
        if (step ->> 'id') !~ '^[0-9a-f-]{36}$' or (step ->> 'off') !~ '^\d{1,4}$' then continue; end if;
        insert into public.coach_item_sends (item_id, link_id, direct, start_on)
          select i.id, p_link, true, base + (step ->> 'off')::int
            from public.coach_items i
           where i.id = (step ->> 'id')::uuid and i.coach_id = l.coach_id and i.kind = 'package'
          on conflict (item_id, link_id) do nothing;
      end loop;
    end if;
    if jsonb_typeof(pk -> 'iids') = 'array' then
      insert into public.coach_item_sends (item_id, link_id, direct)
        select i.id, p_link, true
          from public.coach_items i
         where i.coach_id = l.coach_id and not i.to_all
           and i.id::text in (select jsonb_array_elements_text(pk -> 'iids') limit 200)
        on conflict (item_id, link_id) do nothing;
    end if;
  end if;

  update public.coach_links x set welcomed_at = now() where x.id = p_link;
  return true;
end;
$$;
revoke all on function public.coach_starter_apply(uuid) from public, anon, authenticated;

