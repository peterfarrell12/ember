-- Problems made easy to report, and what broke made easy to read (22 December 2026, for the January pilot).
--
-- Before this, a note sent from Ember went into public.feedback and an error into public.client_errors, and both
-- could only be read by writing SQL. Now:
--  - a report carries where the person was: the names of the last buttons pressed (from the app's own code, never
--    what was on them), the size of the screen, the browser, any error the app hit, and a picture if they add one
--  - an Ember admin (a row of ember_admins) reads reports and errors in the app, says where each stands and can
--    answer; the person sees the answer in the app
--  - an error says which button was pressed just before it, and the same error from many people is one row
-- Nobody reads another person's report through the API but an admin. feedback_send stays for older copies of the app.

-- ---------- a report ----------
alter table public.feedback
  add column state text not null default 'new' check (state in ('new', 'seen', 'fixed', 'closed')),
  add column reply text not null default '' check (char_length(reply) <= 600),
  add column reply_at timestamptz,
  add column reply_seen_at timestamptz,
  add column detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 8000),
  add column photo text not null default '' check (char_length(photo) <= 100);
create index feedback_state on public.feedback (state, created_at desc);

-- A picture a person chose to add. Private: only they and an Ember admin can open it, by a link that runs out.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-pictures', 'report-pictures', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- at most 60 pictures a person, in a folder of their own; counted here so the storage rule never reads its own table
create function public.report_picture_ok(p_name text) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
    and p_name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}\.jpg$')
    and (select count(*) from storage.objects o
          where o.bucket_id = 'report-pictures'
            and (storage.foldername(o.name))[1] = (select auth.uid())::text) < 60;
$$;
revoke all on function public.report_picture_ok(text) from public, anon;
grant execute on function public.report_picture_ok(text) to authenticated;

create policy "report pictures: added to your own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'report-pictures' and public.report_picture_ok(name));
create policy "report pictures: you and an Ember admin open them" on storage.objects
  for select to authenticated
  using (bucket_id = 'report-pictures'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.ember_is_admin())));
create policy "report pictures: you remove your own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'report-pictures' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Only the facts named here are kept, each cut to size: an app cannot put anything else in a report.
create function public.report_facts(d jsonb) returns jsonb
  language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'acts', coalesce((
      select jsonb_agg(a) from (
        select a from jsonb_array_elements_text(
          case when jsonb_typeof(d -> 'acts') = 'array' then d -> 'acts' else '[]'::jsonb end) with ordinality t(a, i)
        where a ~ '^[A-Za-z][A-Za-z0-9]{0,39}$' and a !~ '^cy[A-Z]' order by i limit 12) x), '[]'::jsonb),
    'errs', coalesce((
      select jsonb_agg(jsonb_build_object('n', left(e ->> 'n', 60), 'm', left(e ->> 'm', 300), 's', left(e ->> 's', 500)))
      from (
        select e from jsonb_array_elements(
          case when jsonb_typeof(d -> 'errs') = 'array' then d -> 'errs' else '[]'::jsonb end) with ordinality t(e, i)
        where jsonb_typeof(e) = 'object' order by i limit 3) y), '[]'::jsonb),
    'w', case when d ->> 'w' ~ '^\d{1,5}$' then (d ->> 'w')::int else 0 end,
    'h', case when d ->> 'h' ~ '^\d{1,5}$' then (d ->> 'h')::int else 0 end,
    'dark', coalesce(d ->> 'dark', '') = 'true',
    'online', coalesce(d ->> 'online', '') <> 'false',
    'agent', left(coalesce(d ->> 'agent', ''), 300));
$$;
revoke all on function public.report_facts(jsonb) from public, anon, authenticated;

-- Send a report. Twenty a day a person: five was too few for someone trying Ember out all day.
create function public.report_send(p jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  pic text := coalesce(p ->> 'photo', '');
  new_id uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform pg_advisory_xact_lock(hashtextextended('report:' || me::text, 0));
  if (select count(*) from public.feedback f where f.user_id = me and f.created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_much_feedback';
  end if;
  -- a picture is only ever one of their own that is really there
  if pic <> '' and not exists (
    select 1 from storage.objects o
     where o.bucket_id = 'report-pictures' and o.name = pic and (storage.foldername(o.name))[1] = me::text)
  then
    pic := '';
  end if;
  insert into public.feedback (user_id, kind, body, role, screen, platform, version, contact, detail, photo)
  values (me, coalesce(p ->> 'kind', ''), btrim(coalesce(p ->> 'body', '')), coalesce(p ->> 'role', 'self'),
    left(coalesce(p ->> 'screen', ''), 40), coalesce(p ->> 'platform', 'web'), left(coalesce(p ->> 'version', ''), 40),
    coalesce(p ->> 'contact', '') = 'true', public.report_facts(coalesce(p -> 'detail', '{}'::jsonb)), pic)
  returning id into new_id;
  return new_id;
end;
$$;

-- The person's own last ten, with where each stands and any answer.
create function public.report_mine() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
    select f.id, f.created_at, f.kind, f.body, f.screen, f.state, f.reply,
      (f.reply <> '' and f.reply_seen_at is null) as reply_new
    from public.feedback f where f.user_id = (select auth.uid())
    order by f.created_at desc limit 10) x;
$$;

-- The answers have been read.
create function public.report_seen() returns void
  language sql security definer set search_path = ''
as $$
  update public.feedback set reply_seen_at = now()
   where user_id = (select auth.uid()) and reply <> '' and reply_seen_at is null;
$$;

-- ---------- an error, with the button pressed before it ----------
alter table public.client_errors add column act text not null default '';
drop policy "report as yourself" on public.client_errors;
create policy "report as yourself" on public.client_errors
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and length(version) <= 40 and length(screen) <= 40 and length(name) <= 60
    and length(message) <= 300 and length(stack) <= 2000 and length(agent) <= 300
    and act ~ '^([A-Za-z][A-Za-z0-9]{0,39})?$' and act !~ '^cy[A-Z]'
  );
create index client_errors_at on public.client_errors (at desc);

-- An error an admin marked fixed. The same fault from a build that had not been seen by then has come back.
create table public.client_error_marks (
  key text primary key check (char_length(key) = 32),
  at timestamptz not null default now(),
  by_id uuid references auth.users on delete set null
);
alter table public.client_error_marks enable row level security;
revoke all on public.client_error_marks from anon, authenticated;

-- the same fault, whoever hit it: its kind, its cleaned message and the button. A line number is not in it, because
-- every build moves those
create function public.client_error_key(p_name text, p_message text, p_act text) returns text
  language sql immutable set search_path = ''
as $$ select md5(p_name || chr(10) || p_message || chr(10) || p_act) $$;
revoke all on function public.client_error_key(text, text, text) from public, anon, authenticated;

-- ---------- an Ember admin's side ----------
create function public.report_admin_check() returns void
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not coalesce(public.ember_is_admin(), false) then raise exception 'not_allowed'; end if;
end;
$$;
revoke all on function public.report_admin_check() from public, anon, authenticated;

-- How many wait: reports not yet looked at, and faults seen in the last week that are not marked fixed.
create function public.report_admin_waiting() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.report_admin_check();
  return jsonb_build_object(
    'reports', (select count(*) from public.feedback where state = 'new'),
    'last', (select max(created_at) from public.feedback where state = 'new'),
    'errors', (select count(distinct public.client_error_key(e.name, e.message, e.act)) from public.client_errors e
      where e.at > now() - interval '7 days' and not exists (
        select 1 from public.client_error_marks m
         where m.key = public.client_error_key(e.name, e.message, e.act))));
end;
$$;

-- The newest hundred reports. An email address is given only where the person said they may be written to; four
-- letters stand for who it was otherwise, so several from one person can be read together.
create function public.report_admin_list() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.report_admin_check();
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
    select f.id, f.created_at, f.kind, f.body, f.role, f.screen, f.platform, f.version, f.state, f.reply, f.detail,
      f.photo, left(md5(f.user_id::text), 4) as who,
      case when f.contact then coalesce(u.email, '') else '' end as email
    from public.feedback f left join auth.users u on u.id = f.user_id
    order by f.created_at desc limit 100) x);
end;
$$;

-- Say where a report stands, and answer it. An answer that changes is unread again.
create function public.report_admin_set(p_id uuid, p_state text, p_reply text default null) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  words text := case when p_reply is null then null else left(btrim(p_reply), 600) end;
begin
  perform public.report_admin_check();
  if coalesce(p_state, '') not in ('new', 'seen', 'fixed', 'closed') then raise exception 'bad_state'; end if;
  update public.feedback f set
    state = p_state,
    reply_at = case when words is not null and words <> f.reply then now() else f.reply_at end,
    reply_seen_at = case when words is not null and words <> f.reply then null else f.reply_seen_at end,
    reply = coalesce(words, f.reply)
  where f.id = p_id;
  if not found then raise exception 'gone'; end if;
end;
$$;

-- What broke in the last thirty days: one row a fault, with how many people hit it and the newest place in the code.
create function public.error_admin_list() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.report_admin_check();
  return (
    with e as (
      select public.client_error_key(c.name, c.message, c.act) as key, c.*
      from public.client_errors c where c.at > now() - interval '30 days'
    ), g as (
      select e.key, min(e.name) as name, min(e.message) as message, min(e.act) as act,
        count(*) as n, count(distinct e.user_id) as people, min(e.at) as first, max(e.at) as last,
        (array_agg(e.version order by e.at desc))[1] as version,
        (array_agg(e.stack order by e.at desc))[1] as stack,
        array_agg(distinct e.screen) as screens,
        (array_agg(distinct e.agent))[1:6] as agents
      from e group by e.key
    )
    select coalesce(jsonb_agg(to_jsonb(x) order by x.last desc), '[]'::jsonb) from (
      select g.*, case
        when m.key is null then 'open'
        when exists (select 1 from e where e.key = g.key and e.at > m.at and e.version not in (
          select v.version from public.client_errors v where v.at <= m.at)) then 'back'
        else 'fixed' end as state
      from g left join public.client_error_marks m on m.key = g.key
      order by g.last desc limit 100) x);
end;
$$;

create function public.error_admin_mark(p_key text, p_fixed boolean) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  perform public.report_admin_check();
  if p_key !~ '^[0-9a-f]{32}$' then raise exception 'bad_key'; end if;
  if p_fixed then
    insert into public.client_error_marks (key, by_id) values (p_key, (select auth.uid()))
    on conflict (key) do update set at = now(), by_id = excluded.by_id;
  else
    delete from public.client_error_marks where key = p_key;
  end if;
end;
$$;

-- ---------- an admin is told ----------
insert into public.push_kind_list (k, who) values ('report', 'admin') on conflict do nothing;

create function public.push_on_report() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare a record;
begin
  if new.kind <> 'problem' then return new; end if;
  for a in select x.user_id from public.ember_admins x where x.user_id <> new.user_id loop
    begin
      perform public.push_add(a.user_id, 'report', 'rep:' || new.id, 'Ember', 'Someone reported a problem', 'rep', 'rep');
    exception when others then null; -- a notification that cannot be made never loses the report itself
    end;
  end loop;
  return new;
end;
$$;
revoke all on function public.push_on_report() from public, anon, authenticated;
create trigger push_on_report after insert on public.feedback
  for each row execute function public.push_on_report();

revoke all on function public.report_send(jsonb) from public, anon;
revoke all on function public.report_mine() from public, anon;
revoke all on function public.report_seen() from public, anon;
revoke all on function public.report_admin_waiting() from public, anon;
revoke all on function public.report_admin_list() from public, anon;
revoke all on function public.report_admin_set(uuid, text, text) from public, anon;
revoke all on function public.error_admin_list() from public, anon;
revoke all on function public.error_admin_mark(text, boolean) from public, anon;
grant execute on function public.report_send(jsonb) to authenticated;
grant execute on function public.report_mine() to authenticated;
grant execute on function public.report_seen() to authenticated;
grant execute on function public.report_admin_waiting() to authenticated;
grant execute on function public.report_admin_list() to authenticated;
grant execute on function public.report_admin_set(uuid, text, text) to authenticated;
grant execute on function public.error_admin_list() to authenticated;
grant execute on function public.error_admin_mark(text, boolean) to authenticated;
