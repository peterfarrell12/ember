-- Automations: a coach's own rules, run on the server every fifteen minutes, so they happen on time whether
-- or not the coach has Ember open (until now they ran only while the coach's app was open).
--
--   coach_rules      a coach's rules: when something happens (kind, n), do something (act, body, arg), and
--                    whether to ask first. Only the coach reads and writes them.
--   coach_auto       a coach's switches for all their rules: pause everything, and the clients rules are off for.
--   coach_rule_runs  one row for each rule, client and occasion: the record that it happened, and what was
--                    done. The unique key is what makes each occasion happen once, however often the server
--                    looks. The coach reads them; only the server and the two functions below write them.
--   coach_links      gains the client's own say: mute automatic messages, quiet hours, their time zone.
--
-- What the server reads to decide is only what the coach could already see: the copy the client's app shares
-- (coach_status), the check-ins and photos they sent, and what the coach set (coach_assign). Nothing here
-- reads a client's diary.
--
-- The rules that hold (owner's decision, 2 December 2026): a rule in the coach's own words may send by itself
-- when the coach turns "Ask me first" off; anything Ember AI drafts always waits for the coach to send it
-- (act 'draft' cannot be saved with ask off, and a draft is only sent by coach_rule_send, which the coach calls).
-- A rule never changes a client's diary: it sends a message, or sets something the client is shown or offered,
-- through the same coach_assign and coach_item_sends a coach uses by hand. A message a rule sent by itself is
-- marked (ref.a) so the client is told it was scheduled.

create table public.coach_rules (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null default auth.uid() references auth.users on delete cascade,
  kind       text not null check (kind in ('joined', 'quiet', 'due', 'late', 'answered', 'streak', 'progend', 'phaseend', 'nophoto', 'noweigh', 'logdrop')),
  n          integer not null default 0 check (n between 0 and 90),
  act        text not null default 'msg' check (act in ('msg', 'remind', 'photos', 'form', 'habit', 'item', 'draft')),
  body       text not null default '' check (char_length(body) <= 1200),
  arg        jsonb not null default '{}'::jsonb check (jsonb_typeof(arg) = 'object' and octet_length(arg::text) <= 20000),
  enabled    boolean not null default true,
  ask        boolean not null default true,
  pos        integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- what Ember AI writes is never sent without the coach
  check (act <> 'draft' or ask)
);
create index coach_rules_coach on public.coach_rules (coach_id, pos);
alter table public.coach_rules enable row level security;

create function public.coach_rules_count() returns bigint
  language sql stable security definer set search_path = ''
as $$
  select count(*) from public.coach_rules r where r.coach_id = (select auth.uid());
$$;
revoke all on function public.coach_rules_count() from public, anon;
grant execute on function public.coach_rules_count() to authenticated;

create policy "rules: a coach reads their own" on public.coach_rules
  for select to authenticated using (coach_id = (select auth.uid()));
create policy "rules: a coach adds their own, up to 40" on public.coach_rules
  for insert to authenticated with check (coach_id = (select auth.uid()) and public.coach_rules_count() < 40);
create policy "rules: a coach changes their own" on public.coach_rules
  for update to authenticated using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
create policy "rules: a coach removes their own" on public.coach_rules
  for delete to authenticated using (coach_id = (select auth.uid()));
revoke all on public.coach_rules from anon, authenticated;
grant select, delete on public.coach_rules to authenticated;
grant insert (id, kind, n, act, body, arg, enabled, ask, pos) on public.coach_rules to authenticated;
grant update (kind, n, act, body, arg, enabled, ask, pos, updated_at) on public.coach_rules to authenticated;

create table public.coach_auto (
  coach_id   uuid primary key default auth.uid() references auth.users on delete cascade,
  paused     boolean not null default false,
  off_links  uuid[] not null default '{}' check (cardinality(off_links) <= 500),
  moved      boolean not null default false, -- the rules once kept in the coach's own document were copied here
  ran_at     timestamptz,                     -- the last time the coach's app asked for a run, to keep that to one a minute
  updated_at timestamptz not null default now()
);
alter table public.coach_auto enable row level security;
create policy "auto: a coach reads their own" on public.coach_auto
  for select to authenticated using (coach_id = (select auth.uid()));
create policy "auto: a coach sets their own" on public.coach_auto
  for insert to authenticated with check (coach_id = (select auth.uid()));
create policy "auto: a coach changes their own" on public.coach_auto
  for update to authenticated using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
revoke all on public.coach_auto from anon, authenticated;
grant select on public.coach_auto to authenticated;
grant insert (coach_id, paused, off_links, moved, updated_at) on public.coach_auto to authenticated;
-- coach_id too, because the app saves with an upsert, which names every column it sends; the policy keeps it theirs
grant update (coach_id, paused, off_links, moved, updated_at) on public.coach_auto to authenticated;

create table public.coach_rule_runs (
  id         bigint generated always as identity primary key,
  rule_id    uuid not null references public.coach_rules on delete cascade,
  coach_id   uuid not null references auth.users on delete cascade,
  link_id    uuid not null references public.coach_links on delete cascade,
  occ        text not null check (char_length(occ) between 1 and 120),
  kind       text not null,
  act        text not null,
  state      text not null check (state in ('pending', 'drafting', 'queued', 'sent', 'skipped', 'edited', 'muted', 'failed', 'gone')),
  body       text not null default '' check (char_length(body) <= 4000),
  auto       boolean not null default false, -- sent by itself, without the coach pressing Send
  created_at timestamptz not null default now(),
  done_at    timestamptz,
  unique (rule_id, link_id, occ)
);
create index coach_rule_runs_coach on public.coach_rule_runs (coach_id, created_at desc);
create index coach_rule_runs_open on public.coach_rule_runs (state) where state in ('queued', 'drafting');
alter table public.coach_rule_runs enable row level security;
create policy "runs: a coach reads their own" on public.coach_rule_runs
  for select to authenticated using (coach_id = (select auth.uid()));
revoke all on public.coach_rule_runs from anon, authenticated;
grant select on public.coach_rule_runs to authenticated;

-- the client's own say over what is automatic
alter table public.coach_links add column auto_mute boolean not null default false;
alter table public.coach_links add column quiet_from smallint not null default 21 check (quiet_from between 0 and 23);
alter table public.coach_links add column quiet_to smallint not null default 8 check (quiet_to between 0 and 23);
-- coach_links.tz, the client's time zone, is already there (20261209110000_coach_checkin_rounds.sql): empty until
-- their app saves one, and read as Europe/Dublin until then, here as there.

create function public.coach_auto_prefs(p_mute boolean, p_quiet_from smallint, p_quiet_to smallint, p_tz text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_quiet_from not between 0 and 23 or p_quiet_to not between 0 and 23 then raise exception 'not_allowed'; end if;
  if p_tz !~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$' then raise exception 'not_allowed'; end if;
  update public.coach_links l
     set auto_mute = coalesce(p_mute, false), quiet_from = p_quiet_from, quiet_to = p_quiet_to, tz = left(p_tz, 60)
   where l.client_id = me and l.status in ('active', 'paused');
  if not found then raise exception 'no_coach'; end if;
end;
$$;
revoke all on function public.coach_auto_prefs(boolean, smallint, smallint, text) from public, anon;
grant execute on function public.coach_auto_prefs(boolean, smallint, smallint, text) to authenticated;

-- one part of what a coach set for a client, merged in as coach_assign_put does, without its check of who
-- is asking (the callers below have made it)
create function public.coach_assign_merge(p_link uuid, p_part text, p_val jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  merged jsonb;
begin
  if p_part !~ '^[a-z]{1,12}$' then raise exception 'not_allowed'; end if;
  select coalesce((select a.data from public.coach_assign a where a.link_id = p_link), '{}'::jsonb)
    || jsonb_build_object(p_part, coalesce(p_val, '{}'::jsonb) || jsonb_build_object('v', floor(extract(epoch from clock_timestamp()) * 1000)::bigint))
    into merged;
  if octet_length(merged::text) > 600000 then raise exception 'too_large'; end if;
  insert into public.coach_assign (link_id, data, updated_at) values (p_link, merged, now())
    on conflict (link_id) do update set data = excluded.data, updated_at = now();
end;
$$;
revoke all on function public.coach_assign_merge(uuid, text, jsonb) from public, anon, authenticated;

-- Do what a run says. Marked done first, in the same transaction as the doing, so it can never happen twice.
-- p_body: the words to send, when the coach changed them (or approved a draft). p_auto: the server is
-- sending by itself, so a client who muted automatic messages is not sent it.
-- Returns the state the run ends in.
create function public.coach_rule_do(p_run bigint, p_body text, p_auto boolean) returns text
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
  -- Ember AI's draft is sent only by the coach, never by the server
  if p_auto and run.act = 'draft' then return run.state; end if;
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

-- The coach sends what a rule prepared, as it is or in their own changed words.
create function public.coach_rule_send(p_run bigint, p_body text default null) returns text
  language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.coach_rule_runs r where r.id = p_run and r.coach_id = (select auth.uid())) then
    raise exception 'not_found';
  end if;
  return public.coach_rule_do(p_run, p_body, false);
end;
$$;
revoke all on function public.coach_rule_send(bigint, text) from public, anon;
grant execute on function public.coach_rule_send(bigint, text) to authenticated;

-- The server sends what a rule prepared that does not ask first. Only the server can call it.
create function public.coach_rule_auto(p_run bigint) returns text
  language plpgsql security definer set search_path = ''
as $$
begin
  return public.coach_rule_do(p_run, null, true);
end;
$$;
revoke all on function public.coach_rule_auto(bigint) from public, anon, authenticated;
grant execute on function public.coach_rule_auto(bigint) to service_role;

-- The coach skips what a rule prepared, or takes it to change in the conversation.
create function public.coach_rule_mark(p_run bigint, p_state text) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if p_state not in ('skipped', 'edited') then raise exception 'not_allowed'; end if;
  update public.coach_rule_runs r set state = p_state, done_at = now()
   where r.id = p_run and r.coach_id = (select auth.uid()) and r.state in ('pending', 'drafting', 'queued');
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.coach_rule_mark(bigint, text) from public, anon;
grant execute on function public.coach_rule_mark(bigint, text) to authenticated;

-- Ember AI's draft for a run, written by the coach's own app with the coach's own allowance of Ember AI (the
-- same requests the coach makes by hand from a check-in or a conversation, with the same things left out).
-- It waits as pending: only coach_rule_send, called by the coach, sends it.
create function public.coach_rule_drafted(p_run bigint, p_body text) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if char_length(coalesce(p_body, '')) > 4000 then raise exception 'too_large'; end if;
  update public.coach_rule_runs r set state = 'pending', body = btrim(coalesce(p_body, ''))
   where r.id = p_run and r.coach_id = (select auth.uid()) and r.state = 'drafting';
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.coach_rule_drafted(bigint, text) from public, anon;
grant execute on function public.coach_rule_drafted(bigint, text) to authenticated;

-- The coach's app asks the server to run their rules when it opens: at most once a minute for each coach.
create function public.coach_auto_touch(p_coach uuid) returns boolean
  language plpgsql security definer set search_path = ''
as $$
begin
  -- at most once a minute, unless the coach changed a rule or their settings since the last run: what they
  -- just set up is looked at straight away
  insert into public.coach_auto (coach_id, ran_at) values (p_coach, now())
    on conflict (coach_id) do update set ran_at = now()
    where public.coach_auto.ran_at is null
      or public.coach_auto.ran_at < now() - interval '1 minute'
      or public.coach_auto.updated_at > public.coach_auto.ran_at
      or exists (select 1 from public.coach_rules r
                 where r.coach_id = p_coach and r.updated_at > public.coach_auto.ran_at);
  return found;
end;
$$;

-- the time a rule or the settings changed is the database's own, whatever the app sends
create function public.coach_auto_stamp() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger coach_rules_stamp before insert or update on public.coach_rules
  for each row execute function public.coach_auto_stamp();
create trigger coach_auto_stamp before insert or update of paused, off_links, moved on public.coach_auto
  for each row execute function public.coach_auto_stamp();
revoke all on function public.coach_auto_touch(uuid) from public, anon, authenticated;
grant execute on function public.coach_auto_touch(uuid) to service_role;

-- ---------- the schedule ----------
-- Every fifteen minutes the database calls the automations server function. The call carries a secret
-- that is made here, kept in the project's vault, and never in git; the function checks it with
-- automations_secret_ok(). Where pg_cron, pg_net or the vault are not available (a bare local database),
-- nothing is scheduled and a coach's rules still run when their app opens.
create function public.automations_secret_ok(p text) returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
declare
  s text;
begin
  if to_regclass('vault.decrypted_secrets') is null or coalesce(p, '') = '' then return false; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into s using 'ember_cron_secret';
  return s is not null and length(s) >= 32 and s = p;
end;
$$;
revoke all on function public.automations_secret_ok(text) from public, anon, authenticated;
grant execute on function public.automations_secret_ok(text) to service_role;

create function public.automations_tick() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  s text;
  u text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into s using 'ember_cron_secret';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into u using 'ember_functions_url';
  if s is null or u is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 55000)'
    using rtrim(u, '/') || '/automations',
          jsonb_build_object('Content-Type', 'application/json', 'x-ember-cron', s),
          '{"run": "all"}'::jsonb;
end;
$$;
revoke all on function public.automations_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and to_regclass('vault.secrets') is not null then
    create extension if not exists pg_cron;
    create extension if not exists pg_net with schema extensions;
    if not exists (select 1 from vault.secrets where name = 'ember_cron_secret') then
      perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ember_cron_secret', 'Calls from the schedule to the automations function');
    end if;
    -- the hosted project's functions; a local database calls its own the same way once this is changed there
    if not exists (select 1 from vault.secrets where name = 'ember_functions_url') then
      perform vault.create_secret('https://unltsodmqvtztqjyfvuq.supabase.co/functions/v1', 'ember_functions_url', 'Where the schedule finds the server functions');
    end if;
    perform cron.schedule('ember-automations', '*/15 * * * *', 'select public.automations_tick()');
  end if;
end;
$$;
