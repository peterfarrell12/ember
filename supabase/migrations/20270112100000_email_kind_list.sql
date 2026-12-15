-- The kinds of email are a table, so each feature adds its own in its own migration and none of
-- them has to rewrite a function that another feature also rewrites:
--
--   insert into public.email_kind_list (kind, stream) values ('my_kind', 'account')
--   on conflict (kind) do nothing;
--
-- and a layout of the same name in supabase/functions/_shared/mail-layouts.js. The stream is fixed
-- when the kind is first added: `account` is an email about the person's own enquiry, booking or
-- coaching in fixed words; `coach` is a coach's own words, which needs a consent record and gets
-- the footer and the unsubscribe link from the server. Nobody reads or writes this through the API.
create table public.email_kind_list (
  kind   text primary key check (kind ~ '^[a-z][a-z0-9_]{1,39}$'),
  stream text not null check (stream in ('account', 'coach'))
);
alter table public.email_kind_list enable row level security;
revoke all on public.email_kind_list from anon, authenticated;

insert into public.email_kind_list (kind, stream) values
  ('reply_confirm', 'account'),  -- a coach confirms the address replies go to
  ('sender_test', 'coach'),      -- a coach's test to themselves
  ('coach_news', 'coach'),       -- a broadcast's copy by email
  ('campaign', 'coach'),
  ('sequence', 'coach')
on conflict (kind) do nothing;

-- a kind's stream never changes once it is in: moving one from `coach` to `account` would let a
-- coach's words out without the consent check
create function public.email_kind_keep() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  raise exception 'an email kind keeps its name and its stream';
end;
$$;
create trigger email_kind_keep before update on public.email_kind_list
  for each row execute function public.email_kind_keep();

-- email_add reads the kinds here, as before
create or replace function public.email_kinds() returns table (kind text, stream text)
  language sql stable security definer set search_path = ''
as $$
  select k.kind, k.stream from public.email_kind_list k;
$$;
revoke all on function public.email_kinds() from public, anon, authenticated;

-- ---------- the claim looks only at what can go ----------
-- It used to read the oldest 500 due rows and pass over any it had to hold (a coach over today's limit or
-- paused, the shared ceiling reached, the owner's switch off). With 500 held rows at the head nothing behind
-- them was ever looked at, an account email included. Now a row that must wait is not read at all, and an
-- account email goes before a coach's news. The rules for each row taken are as they were.
create or replace function public.email_claim(p_n integer default 50)
  returns table (id bigint, ws uuid, kind text, stream text, to_email text, vars jsonb, sender jsonb, token text)
  language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  s public.email_senders;
  tk text;
  took integer := 0;
  lefts jsonb := '{}'::jsonb;
  shared_left integer;
  n integer;
  own boolean;
  mk boolean := public.email_marketing_on();
begin
  if not public.email_on() then return; end if;
  select public.email_limit('shared_all')::integer - count(*) into shared_left
    from public.email_queue q
    join public.email_senders x on x.coach_id = q.ws
    where q.stream = 'coach' and q.kind <> 'sender_test' and q.state = 'sent' and q.sent_at >= date_trunc('day', now())
      and not (x.mode = 'own' and x.domain_state = 'ok');
  for r in
    with due as (
      select q.id, q.ws, q.stream, q.kind, q.send_at from public.email_queue q
        where q.state = 'queued' and q.send_at <= now() and q.tries < 3
    ), can as (
      -- the coaches with news due who may send some of it now
      select x.coach_id from public.email_senders x
        where x.coach_id in (select d.ws from due d where d.stream = 'coach' and d.kind <> 'sender_test')
          and mk and x.paused_at is null and public.email_left(x.coach_id) > 0
          and (shared_left > 0 or (x.mode = 'own' and x.domain_state = 'ok'))
    )
    select q.* from public.email_queue q
      where q.id in (
        select d.id from due d
          where d.stream <> 'coach' or d.kind = 'sender_test'
            or d.ws in (select c.coach_id from can c)
            -- a coach's email with no sender behind it is read so that it can be dropped
            or not exists (select 1 from public.email_senders x where x.coach_id = d.ws)
          order by (d.stream <> 'coach') desc, d.send_at, d.id limit 500)
      order by (q.stream <> 'coach') desc, q.send_at, q.id
      for update of q skip locked
  loop
    exit when took >= greatest(1, least(coalesce(p_n, 50), 200));
    continue when r.state <> 'queued';
    s := null;
    tk := null;
    if r.ws is not null then select * into s from public.email_senders x where x.coach_id = r.ws; end if;
    if r.stream = 'coach' then
      if s.coach_id is null then
        update public.email_queue q set state = 'dropped' where q.id = r.id;
        continue;
      end if;
      if r.kind <> 'sender_test' then
        if s.paused_at is not null or not mk then continue; end if;
        own := s.mode = 'own' and s.domain_state = 'ok';
        n := coalesce((lefts ->> r.ws::text)::integer, public.email_left(r.ws));
        if n <= 0 or (not own and shared_left <= 0) then continue; end if;
        lefts := lefts || jsonb_build_object(r.ws::text, n - 1);
        if not own then shared_left := shared_left - 1; end if;
        insert into public.email_links (token, ws, email)
          values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), r.ws, r.to_email)
          on conflict on constraint email_links_ws_email_key do nothing;
        select l.token into tk from public.email_links l where l.ws = r.ws and l.email = r.to_email;
        update public.email_senders x set first_sent_on = current_date
          where x.coach_id = r.ws and x.first_sent_on is null;
      end if;
    end if;
    update public.email_queue q set state = 'sent', sent_at = now(), tries = q.tries + 1 where q.id = r.id;
    took := took + 1;
    id := r.id; ws := r.ws; kind := r.kind; stream := r.stream; to_email := r.to_email; vars := r.vars; token := tk;
    sender := case when s.coach_id is null then null else jsonb_build_object(
      'from_name', s.from_name, 'reply_to', case when s.reply_ok then s.reply_to end, 'biz', s.biz, 'addr', s.addr,
      'domain', case when s.mode = 'own' and s.domain_state = 'ok' then s.domain end) end;
    return next;
  end loop;
end;
$$;
