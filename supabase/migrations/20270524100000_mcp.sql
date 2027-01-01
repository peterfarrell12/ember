-- Ember as a connector (owner's request, 1 January 2027: link Ember into his own 2027 dashboard).
--
-- The `mcp` server function answers an assistant or a dashboard that speaks the Model Context Protocol. It is
-- read only, and it reads one account: the one its key belongs to.
--
--   mcp_keys    one row per person: the SHA-256 of their key. Nobody reads it through the API.
--   mcp_make    makes a key for one account and gives it back once. Nobody can call it through the API: the
--               owner runs it in the SQL editor, so no one has a connector until he says so.
--   mcp_read    what the server function asks, with a key and a run of days. Only the server function may call
--               it. It gives back the parts of that person's own diary the function works from, and never a
--               client's record, a message, a photo, a cycle, a payment or a connection to another app.
--
-- A new key replaces the old one at once. To turn it off: delete from public.mcp_keys.

create table public.mcp_keys (
  user_id    uuid primary key references auth.users on delete cascade,
  hash       text not null unique,
  created_at timestamptz not null default now()
);
alter table public.mcp_keys enable row level security;
revoke all on public.mcp_keys from anon, authenticated;

create function public.mcp_make(p_email text) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  who uuid;
  k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select u.id into strict who from auth.users u where lower(u.email) = lower(btrim(p_email));
  insert into public.mcp_keys (user_id, hash)
    values (who, encode(sha256(convert_to(k, 'UTF8')), 'hex'))
    on conflict (user_id) do update set hash = excluded.hash, created_at = now();
  return k;
end;
$$;
revoke all on function public.mcp_make(text) from public, anon, authenticated, service_role;

create function public.mcp_read(p_key text, p_from date, p_to date) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  who uuid;
  prof jsonb;
  days jsonb;
  sess jsonb;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return null; end if;
  select k.user_id into who from public.mcp_keys k
    where k.hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  if who is null then return null; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'bad_range';
  end if;

  -- named one by one, so something new in the profile stays out until it is added here
  select jsonb_build_object(
           't', d.data -> 't', 'goal', d.data -> 'goal', 'goalKg', d.data -> 'goalKg', 'xp', d.data -> 'xp',
           'best', d.data -> 'best', 'brks', d.data -> 'brks', 'wts', d.data -> 'wts',
           'habits', d.data -> 'habits', 'hbd', d.data -> 'hbd', 'tasks', d.data -> 'tasks',
           -- of each day's line only whether it was logged: a watch's figures are in the rest of it
           'hist', (select jsonb_object_agg(h.key, jsonb_build_object('n', h.value -> 'n', 'z', h.value -> 'z', 'im', h.value -> 'im'))
                      from jsonb_each(case when jsonb_typeof(d.data -> 'hist') = 'object' then d.data -> 'hist' else '{}'::jsonb end) h))
    into prof
    from public.user_docs d where d.user_id = who and d.kind = 'profile' and d.id = '';

  select coalesce(jsonb_agg(jsonb_build_object(
           'date', d.id, 'e', d.data -> 'e', 'w', d.data -> 'w', 'cf', d.data -> 'cf', 'x', d.data -> 'x',
           'tk', d.data -> 'tk', 'done', d.data -> 'done') order by d.id), '[]'::jsonb)
    into days
    from public.user_docs d
   where d.user_id = who and d.kind = 'days'
     and d.id >= to_char(p_from, 'YYYY-MM-DD') and d.id <= to_char(p_to, 'YYYY-MM-DD');

  select coalesce(jsonb_agg(s.value), '[]'::jsonb) into sess
    from public.user_docs d,
         jsonb_array_elements(case when jsonb_typeof(d.data -> 'sess') = 'array' then d.data -> 'sess' else '[]'::jsonb end) s
   where d.user_id = who and d.kind = 'meta' and d.id = 'train'
     and s.value ->> 'd' >= to_char(p_from, 'YYYY-MM-DD') and s.value ->> 'd' <= to_char(p_to, 'YYYY-MM-DD');

  return jsonb_build_object('profile', prof, 'days', days, 'sess', sess);
end;
$$;
revoke all on function public.mcp_read(text, date, date) from public, anon, authenticated;
grant execute on function public.mcp_read(text, date, date) to service_role;
