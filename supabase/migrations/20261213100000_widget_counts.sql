-- A coach's iPhone widgets, kept fresh while Ember is closed (owner's approval, 3 December 2026, decision 3 of
-- the widgets plan: "let the widget ask Ember's server for counts only, with a key of its own that can read
-- nothing else and is cancelled at sign-out").
--
-- A widget cannot hold the person's sign-in: it runs outside the app and would have to keep a token that
-- opens the whole account. So the app asks for a key of a different kind and hands it to the phone:
--
--   widget_keys     one row per person: the SHA-256 of their key. Nobody can read it through the API. The key
--                   itself is given back once, when it is made, and is never stored here.
--   widget_counts   what the key opens: four numbers about the person's own coaching desk, and nothing
--                   else. No name, no message, no answer, no figure of any client.
--
-- Making a new key replaces the old one, so a key lives on one phone at a time. Signing out drops it.

create table public.widget_keys (
  user_id    uuid primary key references auth.users on delete cascade,
  hash       text not null unique,
  created_at timestamptz not null default now()
);
alter table public.widget_keys enable row level security;
revoke all on public.widget_keys from anon, authenticated;

-- The signed-in person's app asks for a key. 244 random bits; only its hash is kept.
create function public.widget_key_make() returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if me is null then raise exception 'not_allowed'; end if;
  insert into public.widget_keys (user_id, hash)
    values (me, encode(sha256(convert_to(k, 'UTF8')), 'hex'))
    on conflict (user_id) do update set hash = excluded.hash, created_at = now();
  return k;
end;
$$;
revoke all on function public.widget_key_make() from public, anon;
grant execute on function public.widget_key_make() to authenticated;

-- Signing out, or switching the widgets' freshness off: the key stops working at once.
create function public.widget_key_drop() returns void
  language sql security definer set search_path = ''
as $$
  delete from public.widget_keys k where k.user_id = (select auth.uid());
$$;
revoke all on function public.widget_key_drop() from public, anon;
grant execute on function public.widget_key_drop() to authenticated;

-- What a widget asks, with the key and no sign-in. Counts only, of the key's owner as a coach:
--   ck      check-ins and forms in that the coach has not replied to (as the app's To do counts them)
--   msg     clients with a message the coach has not read
--   unread  those messages
--   calls   booked calls from an hour ago to 24 hours from now
-- A key that is not known gets null, which says nothing about whose it might have been.
create function public.widget_counts(p_key text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  who uuid;
  n_ck integer;
  n_msg integer;
  n_unread integer;
  n_calls integer;
begin
  if p_key is null or char_length(p_key) <> 64 then return null; end if;
  select k.user_id into who from public.widget_keys k
    where k.hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  if who is null then return null; end if;

  select count(*) into n_ck
    from public.coach_checkins c
    join public.coach_links l on l.id = c.link_id
   where l.coach_id = who and l.status = 'active'
     and c.feedback is null and c.kind not in ('self', 'agree');

  select count(*) filter (where x.n > 0), coalesce(sum(x.n), 0) into n_msg, n_unread
    from (
      select count(m.id) as n
        from public.coach_links l
        left join public.coach_reads r on r.link_id = l.id and r.user_id = who
        left join public.coach_messages m
          on m.link_id = l.id and m.sender <> who and m.created_at > coalesce(r.read_at, '-infinity'::timestamptz)
       where l.coach_id = who and l.status = 'active'
       group by l.id
    ) x;

  select count(*) into n_calls
    from public.coach_slots s
   where s.coach_id = who and s.link_id is not null
     and s.starts_at > now() - interval '1 hour' and s.starts_at < now() + interval '24 hours';

  return jsonb_build_object(
    'at', floor(extract(epoch from now()) * 1000),
    'ck', n_ck, 'msg', n_msg, 'unread', n_unread, 'calls', n_calls);
end;
$$;
revoke all on function public.widget_counts(text) from public;
grant execute on function public.widget_counts(text) to anon, authenticated;
