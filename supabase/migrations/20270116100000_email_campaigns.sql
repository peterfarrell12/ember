-- Email campaigns (build thread 16; owner's approval, 15 December 2026, of "Email campaigns: the plan":
-- https://claude.ai/artifact/EUU7K5joVaEmuCADNQfPMJ, as recommended: no click counting, a list brought in
-- with the coach stating how those people agreed, confirm by email for the marketing box, pictures).
--
-- A coach's contacts and the one email they send to a chosen group. Everything goes out through the email
-- area's one way in (email_add, kind `campaign`), so its three locks, its limits, its footer, its unsubscribe
-- link and its never-email list hold here with nothing repeated.
--
--   email_contacts   people who are neither a lead nor a client (brought in from a list, or added by hand),
--                    and the coach's own tags for anyone. Leads and clients are joined in when the list is
--                    read (mkt_people), so there is one row a person and no copy to go stale
--   email_confirms   a marketing box ticked on a form, waiting for the person to press the link in one email
--   email_campaigns  the subject, the blocks, who it goes to, where it stands
--   email_sends      one row a person a campaign: queued, or left out and why
--
-- Nobody reads these through the API: everything is an mkt_ function, and every one acts for the signed-in
-- coach on their own contacts. Setters and closers have no way in.
--
-- The rules:
--   - a campaign reaches only an address whose marketing consent stands (email_consent_state = 'ok'), and
--     email_add checks that again; a coach's statement about a list can never bring back someone who
--     unsubscribed, complained or bounced
--   - a client's own address is never shown to the coach: a client is a contact by the name the coach knows
--     them by, and the server holds the address
--   - a test goes only to the coach's own confirmed reply address
--   - opens and clicks are not counted

-- ---------- settings the owner changes in SQL ----------
insert into public.ember_settings (key, value) values
  ('email_confirm', 'true'::jsonb)   -- a marketing box on a form counts only once the person confirms by email
  on conflict (key) do nothing;

insert into public.email_kind_list (kind, stream) values
  ('news_confirm', 'account')        -- "confirm you want this coach's email": fixed words, one button
  on conflict (kind) do nothing;

create function public.mkt_confirm_on() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.value = 'true'::jsonb from public.ember_settings s where s.key = 'email_confirm'), true);
$$;
revoke all on function public.mkt_confirm_on() from public, anon, authenticated;

-- a jsonb list of words as text[], trimmed, small letters where asked, never null
create function public.mkt_arr(p jsonb, p_max integer default 50, p_len integer default 40) returns text[]
  language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(distinct v), '{}')
    from (select left(btrim(x), p_len) as v
            from jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x
            where btrim(x) <> '' limit p_max) y;
$$;

-- ---------- contacts ----------
create table public.email_contacts (
  id         uuid primary key default gen_random_uuid(),
  ws         uuid not null references auth.users on delete cascade,
  -- one of the two: an address the coach gave, or the link of a client (whose address the coach never sees)
  email      text check (email is null or char_length(email) <= 254),
  link_id    uuid references public.coach_links on delete cascade,
  first      text not null default '' check (char_length(first) <= 40),
  last       text not null default '' check (char_length(last) <= 40),
  phone      text not null default '' check (char_length(phone) <= 24),
  tags       text[] not null default '{}' check (cardinality(tags) <= 50),
  -- a person of the list's own (brought in or added by hand); false when the row only holds tags for a lead
  own        boolean not null default false,
  how        text not null default '' check (how in ('', 'import', 'hand')),
  created_at timestamptz not null default now(),
  check ((email is null) <> (link_id is null))
);
create unique index email_contacts_email on public.email_contacts (ws, email) where email is not null;
create unique index email_contacts_link on public.email_contacts (ws, link_id) where link_id is not null;
alter table public.email_contacts enable row level security;
revoke all on public.email_contacts from anon, authenticated;

-- the Sales area's leads, where it is in place (its table is read only here)
create function public.mkt_leads(p_ws uuid)
  returns table (lead_id uuid, link_id uuid, first text, last text, email text, stage text, skind text,
                 src text, src_tag text, tags text[], added timestamptz)
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if to_regclass('public.coach_leads') is null then return; end if;
  return query execute
    'select distinct on (public.email_clean(l.email))
            l.id, l.link_id, l.first, l.last, public.email_clean(l.email), l.stage, l.kind, l.src, l.src_tag,
            l.tags, l.created_at
       from public.coach_leads l
      where l.ws = $1 and l.merged_into is null and public.email_clean(l.email) is not null
      order by public.email_clean(l.email), l.created_at desc'
    using p_ws;
end;
$$;
revoke all on function public.mkt_leads(uuid) from public, anon, authenticated;

-- Everyone a coach holds an email for, one row a person, with the real address (server only).
--   k      the name the app knows the row by: 'e:<address>' or, for a client, 'l:<link>'
--   kind   'lead', 'client' or 'own'
--   shown  false for a client's own account address, which the coach is never given
-- A lead who became a client is the client: their stage, source and tags come along, and what they are sent
-- goes to the address of their own account, where their own switch decides. An address on a list that is a
-- client's own account's is the client too, and is not listed a second time.
create function public.mkt_people(p_ws uuid)
  returns table (k text, kind text, first text, last text, email text, shown boolean, lead_id uuid, link_id uuid,
                 stage text, skind text, src text, src_tag text, tags text[], added timestamptz, own boolean)
  language sql stable security definer set search_path = ''
as $$
  with leads as (select * from public.mkt_leads(p_ws)),
  clients as (
    select l.id as link_id, public.email_clean(u.email) as email, l.client_name,
           coalesce(l.accepted_at, l.created_at) as added
      from public.coach_links l
      join auth.users u on u.id = l.client_id
      where l.coach_id = p_ws and l.status in ('active', 'paused') and l.client_id <> l.coach_id
  )
  select 'l:' || c.link_id, 'client',
         coalesce(nullif(split_part(btrim(c.client_name), ' ', 1), ''), ld.first, 'Client'),
         coalesce(nullif(btrim(substr(btrim(c.client_name), length(split_part(btrim(c.client_name), ' ', 1)) + 1)), ''), ld.last, ''),
         c.email, false, ld.lead_id, c.link_id,
         coalesce(ld.stage, ''), coalesce(ld.skind, ''), coalesce(ld.src, ''), coalesce(ld.src_tag, ''),
         (select coalesce(array_agg(distinct t), '{}') from unnest(coalesce(ld.tags, '{}') || coalesce(x.tags, '{}')) t),
         c.added, false
    from clients c
    left join lateral (select * from leads z where z.link_id = c.link_id or z.email = c.email
                         order by (z.link_id = c.link_id) desc nulls last limit 1) ld on true
    left join public.email_contacts x on x.ws = p_ws and x.link_id = c.link_id
  union all
  select 'e:' || ld.email, 'lead', ld.first, ld.last, ld.email, true, ld.lead_id, null::uuid,
         ld.stage, ld.skind, ld.src, ld.src_tag,
         (select coalesce(array_agg(distinct t), '{}') from unnest(coalesce(ld.tags, '{}') || coalesce(x.tags, '{}')) t),
         ld.added, coalesce(x.own, false)
    from leads ld
    left join public.email_contacts x on x.ws = p_ws and x.email = ld.email
    where not exists (select 1 from clients c where c.link_id = ld.link_id or c.email = ld.email)
  union all
  select 'e:' || x.email, 'own', x.first, x.last, x.email, true, null::uuid, null::uuid, '', '', '', '', x.tags,
         x.created_at, true
    from public.email_contacts x
    where x.ws = p_ws and x.email is not null and x.own
      and not exists (select 1 from leads ld where ld.email = x.email)
      and not exists (select 1 from clients c where c.email = x.email);
$$;
revoke all on function public.mkt_people(uuid) from public, anon, authenticated;

-- ---------- confirm by email ----------
create table public.email_confirms (
  token    text primary key check (char_length(token) = 64),
  ws       uuid not null references auth.users on delete cascade,
  email    text not null check (char_length(email) <= 254),
  wording  text not null default '' check (char_length(wording) <= 40),
  detail   jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 4000),
  asked_at timestamptz not null default now(),
  sends    smallint not null default 0,
  done_at  timestamptz
);
create unique index email_confirms_waiting on public.email_confirms (ws, email) where done_at is null;
alter table public.email_confirms enable row level security;
revoke all on public.email_confirms from anon, authenticated;

-- where a person stands with a coach's email, in the five ways a screen says it:
--   'ok' may be emailed, 'wait' waiting to confirm, 'none' no consent recorded, 'withdrawn' unsubscribed,
--   'suppressed' cannot be emailed (bounced, complained)
create function public.mkt_state(p_ws uuid, p_email text) returns text
  language plpgsql stable security definer set search_path = ''
as $$
declare
  s text;
begin
  if p_email is null then return 'none'; end if;
  s := public.email_consent_state(p_ws, p_email);
  if s = 'suppressed' and exists (select 1 from public.email_suppress x
                                    where x.ws = p_ws and x.email = p_email and x.why = 'unsub') then
    return 'withdrawn';
  end if;
  if s = 'none' and exists (select 1 from public.email_confirms c
                              where c.ws = p_ws and c.email = p_email and c.done_at is null) then
    return 'wait';
  end if;
  return s;
end;
$$;
revoke all on function public.mkt_state(uuid, text) from public, anon, authenticated;

-- A marketing box was ticked on a form: one email with one button, and nothing counts until it is pressed.
-- Asked again, the same link is sent again, at most three times and not twice in a day.
-- Returns 'ok' (already agreed), 'asked', 'waiting' (asked lately) or 'no' (an address that cannot be one, or
-- one that does not exist).
create function public.mkt_news_ask(p_ws uuid, p_email text, p_first text default '', p_wording text default '',
                                    p_detail jsonb default '{}'::jsonb)
  returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  e text := public.email_clean(p_email);
  c public.email_confirms;
  d jsonb := case when jsonb_typeof(p_detail) = 'object' then p_detail else '{}'::jsonb end;
  who text;
begin
  if p_ws is null or e is null then return 'no'; end if;
  if exists (select 1 from public.email_suppress x where x.email = e and x.ws is null) then return 'no'; end if;
  if public.email_consent_state(p_ws, e) = 'ok' then return 'ok'; end if;
  select * into c from public.email_confirms x where x.ws = p_ws and x.email = e and x.done_at is null;
  if c.token is null then
    insert into public.email_confirms (token, ws, email, wording, detail)
      values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), p_ws, e,
              left(coalesce(p_wording, ''), 40), d)
      returning * into c;
  elsif c.sends >= 3 or c.asked_at > now() - interval '1 day' then
    return 'waiting';
  end if;
  select coalesce(nullif(btrim(s.biz), ''), nullif(btrim(s.from_name), '')) into who
    from public.email_senders s where s.coach_id = p_ws;
  if who is null then select p.name into who from public.coach_pages p where p.coach_id = p_ws; end if;
  update public.email_confirms x set sends = x.sends + 1, asked_at = now() where x.token = c.token;
  perform public.email_add(p_ws, 'news_confirm', e,
            jsonb_build_object('n', c.token, 'first', left(btrim(coalesce(p_first, '')), 40), 'coach', coalesce(who, '')),
            jsonb_build_object('n', left(c.token, 16), 'i', c.sends + 1));
  return 'asked';
end;
$$;
revoke all on function public.mkt_news_ask(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.mkt_news_ask(uuid, text, text, text, jsonb) to service_role;

-- The rule sits on the consent records themselves, so every form there is or will be keeps it: a marketing
-- consent from a form is held back and asked for by email, and is written only by mkt_news_confirm (which
-- marks it confirmed). Switched off by the owner (email_confirm false), a ticked box counts at once.
create function public.email_consents_confirm() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.what = 'marketing' and new.how = 'form' and new.agreed and not (new.detail ? 'confirmed_at')
     and public.mkt_confirm_on() then
    perform public.mkt_news_ask(new.ws, new.email, coalesce(new.detail ->> 'first', ''), new.wording, new.detail);
    return null;
  end if;
  return new;
end;
$$;
create trigger email_consents_confirm before insert on public.email_consents
  for each row execute function public.email_consents_confirm();

-- the link in that email: who would be confirming what
create function public.mkt_news_peek(p_token text) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'biz', coalesce(nullif(s.biz, ''), nullif(s.from_name, ''), nullif(p.name, ''), 'this coach'),
           'done', c.done_at is not null)
    from public.email_confirms c
    left join public.email_senders s on s.coach_id = c.ws
    left join public.coach_pages p on p.coach_id = c.ws
    where c.token = p_token;
$$;
revoke all on function public.mkt_news_peek(text) from public, anon, authenticated;
grant execute on function public.mkt_news_peek(text) to service_role;

-- pressed: the consent record is written, with when it was asked for and when it was confirmed. It is the
-- person themselves, so it also takes them off this coach's unsubscribed list (never off the list of
-- addresses that do not exist)
create function public.mkt_news_confirm(p_token text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.email_confirms;
begin
  select * into c from public.email_confirms x where x.token = p_token for update;
  if c.token is null then return null; end if;
  if c.done_at is null then
    update public.email_confirms x set done_at = now() where x.token = c.token;
    delete from public.email_suppress s where s.ws = c.ws and s.email = c.email and s.why in ('unsub', 'complaint', 'soft');
    perform public.email_consent_put(c.ws, c.email, 'marketing', 'form', c.wording,
              c.detail || jsonb_build_object('asked_at', c.asked_at, 'confirmed_at', now()), true);
  end if;
  return public.mkt_news_peek(p_token);
end;
$$;
revoke all on function public.mkt_news_confirm(text) from public, anon, authenticated;
grant execute on function public.mkt_news_confirm(text) to service_role;

-- ---------- what the coach's app reads ----------
-- every contact, as the Contacts page draws it. A client's address is left out.
create function public.mkt_contacts() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  out_ jsonb;
begin
  if me is null then raise exception 'not signed in'; end if;
  with last_sent as (
    select q.to_email, max(q.sent_at) as at
      from public.email_queue q
      where q.ws = me and q.stream = 'coach' and q.state = 'sent' and q.kind <> 'sender_test'
      group by q.to_email
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'k', p.k, 'kind', p.kind, 'first', p.first, 'last', p.last,
           'email', case when p.shown then p.email end,
           'stage', nullif(p.stage, ''), 'sk', nullif(p.skind, ''), 'src', nullif(p.src, ''),
           'tag', nullif(p.src_tag, ''), 'tags', to_jsonb(p.tags), 'at', p.added,
           'own', case when p.own then true end,
           'st', public.mkt_state(me, p.email),
           'why', (select x.why from public.email_suppress x
                     where x.email = p.email and (x.ws = me or x.ws is null) order by x.ws nulls last limit 1),
           'last', ls.at)) order by p.added desc), '[]'::jsonb)
    into out_
    from public.mkt_people(me) p
    left join last_sent ls on ls.to_email = p.email;
  return out_;
end;
$$;
revoke all on function public.mkt_contacts() from public, anon;
grant execute on function public.mkt_contacts() to authenticated;

-- the real address behind a row's name, for the signed-in coach's own contacts only
create function public.mkt_email_of(p_ws uuid, p_k text) returns text
  language sql stable security definer set search_path = ''
as $$
  select p.email from public.mkt_people(p_ws) p where p.k = p_k limit 1;
$$;
revoke all on function public.mkt_email_of(uuid, text) from public, anon, authenticated;

-- one contact's sheet: every consent record in date order, what they were sent, and what blocks them
create function public.mkt_contact(p_k text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  e text;
begin
  if me is null then raise exception 'not signed in'; end if;
  e := public.mkt_email_of(me, p_k);
  if e is null then
    -- a contact not on the list any more (their lead was removed), still found by the address the coach gave
    if left(coalesce(p_k, ''), 2) = 'e:' then e := public.email_clean(substr(p_k, 3)); end if;
    if e is null then return null; end if;
  end if;
  return jsonb_build_object(
    'st', public.mkt_state(me, e),
    'consents', (select coalesce(jsonb_agg(jsonb_build_object(
                    'what', c.what, 'agreed', c.agreed, 'how', c.how, 'wording', c.wording, 'at', c.at,
                    'said', c.detail -> 'said', 'page', c.detail -> 'page',
                    'asked_at', c.detail -> 'asked_at', 'confirmed_at', c.detail -> 'confirmed_at') order by c.id), '[]'::jsonb)
                   from public.email_consents c where c.ws = me and c.email = e),
    'waiting', (select c.asked_at from public.email_confirms c where c.ws = me and c.email = e and c.done_at is null),
    'never', (select jsonb_build_object('why', x.why, 'at', x.at) from public.email_suppress x
                where x.email = e and (x.ws = me or x.ws is null) order by x.ws nulls last limit 1),
    'sent', (select coalesce(jsonb_agg(y.j order by y.at desc), '[]'::jsonb) from (
               select q.sent_at as at, jsonb_build_object(
                        'at', q.sent_at, 'kind', q.kind,
                        'name', (select c.name from public.email_campaigns c where c.id::text = (q.vars ->> 'c')),
                        'delivered', q.delivered_at is not null, 'bounced', q.bounced, 'complained', q.complained) as j
                 from public.email_queue q
                 where q.ws = me and q.to_email = e and q.stream = 'coach' and q.state = 'sent' and q.kind <> 'sender_test'
                 order by q.sent_at desc limit 30) y));
end;
$$;

-- A consent the coach states for someone: how they agreed and when, and that the coach confirmed the
-- sentence shown. It is kept as "stated by the coach", never as the person's own tick, and it never stands
-- against a withdrawal: someone who unsubscribed, complained or bounced stays as they are.
-- p_say: { how: 'site' | 'person' | 'clients' | 'other', when: text, note: text, v: wording version }
create function public.mkt_say_ok(p jsonb) returns boolean
  language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p) = 'object' and coalesce(p ->> 'how', '') in ('site', 'person', 'clients', 'other')
         and btrim(coalesce(p ->> 'when', '')) <> '' and coalesce((p ->> 'yes')::boolean, false);
$$;
create function public.mkt_stated(p_ws uuid, p_email text, p_say jsonb, p_by text) returns boolean
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.mkt_say_ok(p_say) then return false; end if;
  if public.mkt_state(p_ws, p_email) not in ('none', 'wait') then return false; end if;
  -- a client decides by the switch in their own app, never by what their coach states
  if exists (select 1 from public.coach_links l join auth.users u on u.id = l.client_id
               where l.coach_id = p_ws and l.status in ('active', 'paused') and l.client_id <> l.coach_id
                 and public.email_clean(u.email) = p_email) then
    return false;
  end if;
  perform public.email_consent_put(p_ws, p_email, 'marketing', 'coach', left(coalesce(p_say ->> 'v', ''), 40),
            jsonb_build_object('said', jsonb_build_object(
              'how', p_say ->> 'how', 'when', left(btrim(p_say ->> 'when'), 40),
              'note', left(btrim(coalesce(p_say ->> 'note', '')), 200), 'by', p_by)), true);
  return true;
end;
$$;
revoke all on function public.mkt_stated(uuid, text, jsonb, text) from public, anon, authenticated;

-- add one by hand, change one of the list's own, or set the coach's tags on anyone.
-- p: { k?, first, last, email, phone, tags, say? }. Returns the row's name.
create function public.mkt_contact_save(p jsonb) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  k_ text := coalesce(p ->> 'k', '');
  e text;
  tags_ text[] := public.mkt_arr(p -> 'tags', 50, 30);
  lk uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if left(k_, 2) = 'l:' then
    -- a client: only the coach's tags are kept, against the link
    select l.id into lk from public.coach_links l
      where l.id::text = substr(k_, 3) and l.coach_id = me and l.status in ('active', 'paused');
    if lk is null then raise exception 'not_found'; end if;
    insert into public.email_contacts (ws, link_id, tags) values (me, lk, tags_)
      on conflict (ws, link_id) where link_id is not null do update set tags = excluded.tags;
    return k_;
  end if;
  e := public.email_clean(case when k_ <> '' then substr(k_, 3) else p ->> 'email' end);
  if e is null then raise exception 'bad_address'; end if;
  if k_ = '' and (select count(*) from public.email_contacts x where x.ws = me and x.own) >= 10000 then
    raise exception 'too_many';
  end if;
  if k_ = '' then
    insert into public.email_contacts (ws, email, first, last, phone, tags, own, how)
      values (me, e, left(btrim(coalesce(p ->> 'first', '')), 40), left(btrim(coalesce(p ->> 'last', '')), 40),
              left(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+() -]', '', 'g'), 24), tags_, true, 'hand')
      on conflict (ws, email) where email is not null do update
        set own = true, tags = (select coalesce(array_agg(distinct t), '{}') from unnest(public.email_contacts.tags || excluded.tags) t),
            first = case when public.email_contacts.first = '' then excluded.first else public.email_contacts.first end,
            last = case when public.email_contacts.last = '' then excluded.last else public.email_contacts.last end;
  else
    -- a lead's name and address are the Sales area's; here only the tags, and the name of one of the list's own
    insert into public.email_contacts (ws, email, tags) values (me, e, tags_)
      on conflict (ws, email) where email is not null do update
        set tags = excluded.tags,
            first = case when public.email_contacts.own and p ? 'first' then left(btrim(p ->> 'first'), 40) else public.email_contacts.first end,
            last = case when public.email_contacts.own and p ? 'last' then left(btrim(p ->> 'last'), 40) else public.email_contacts.last end;
  end if;
  if p ? 'say' then perform public.mkt_stated(me, e, p -> 'say', 'hand'); end if;
  return 'e:' || e;
end;
$$;

-- take one of the list's own off the list. Their consent records and the never-email list are kept.
create function public.mkt_contact_delete(p_k text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from public.email_contacts x where x.ws = me and x.email = public.email_clean(substr(coalesce(p_k, ''), 3));
end;
$$;

-- Bring a list in. p: { rows: [{ first, last, email, phone, tags, unsub, bounced }], say? }, 2,000 rows a
-- call. Every row is kept as a contact; a consent is recorded only with the coach's statement; a row the
-- file marks unsubscribed or bounced goes on this coach's never-email list.
-- Returns { added, there, stated, never, bad }.
create function public.mkt_import(p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r jsonb;
  e text;
  added integer := 0;
  there integer := 0;
  stated integer := 0;
  never_ integer := 0;
  bad integer := 0;
  had integer;
  fresh boolean;
  say jsonb := p -> 'say';
begin
  if me is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(p -> 'rows') <> 'array' or jsonb_array_length(p -> 'rows') > 2000 then raise exception 'bad_rows'; end if;
  select count(*) into had from public.email_contacts x where x.ws = me and x.own;
  for r in select * from jsonb_array_elements(p -> 'rows') loop
    e := public.email_clean(r ->> 'email');
    if e is null then bad := bad + 1; continue; end if;
    if had + added >= 10000 then raise exception 'too_many'; end if;
    insert into public.email_contacts (ws, email, first, last, phone, tags, own, how)
      values (me, e, left(btrim(coalesce(r ->> 'first', '')), 40), left(btrim(coalesce(r ->> 'last', '')), 40),
              left(regexp_replace(coalesce(r ->> 'phone', ''), '[^0-9+() -]', '', 'g'), 24),
              public.mkt_arr(r -> 'tags', 50, 30), true, 'import')
      on conflict (ws, email) where email is not null do update
        set tags = (select coalesce(array_agg(distinct t), '{}') from unnest(public.email_contacts.tags || excluded.tags) t),
            first = case when public.email_contacts.first = '' then excluded.first else public.email_contacts.first end,
            last = case when public.email_contacts.last = '' then excluded.last else public.email_contacts.last end,
            own = true
      returning (xmax = 0) into fresh;
    if fresh then added := added + 1; else there := there + 1; end if;
    if coalesce((r ->> 'unsub')::boolean, false) or coalesce((r ->> 'bounced')::boolean, false) then
      if not exists (select 1 from public.email_suppress x where x.email = e and (x.ws = me or x.ws is null)) then
        perform public.email_consent_put(me, e, 'marketing', 'coach', '',
                  jsonb_build_object('said', jsonb_build_object('file', case when coalesce((r ->> 'unsub')::boolean, false) then 'unsubscribed' else 'bounced' end)), false);
        perform public.email_suppress_add(me, e, case when coalesce((r ->> 'unsub')::boolean, false) then 'unsub' else 'bounce' end);
      end if;
      never_ := never_ + 1;
    elsif public.mkt_stated(me, e, say, 'import') then
      stated := stated + 1;
    end if;
  end loop;
  return jsonb_build_object('added', added, 'there', there, 'stated', stated, 'never', never_, 'bad', bad);
end;
$$;

-- ---------- who a campaign goes to ----------
-- p_aud: { who: '' | 'lead' | 'client' | 'own', stages: [stage ids], src: [source keys], tags: [tags, any of],
--          days: added in the last so many days, only: [row names] }. One row an address: a person on the list
-- twice (their own account's address is also on an imported list) is the client.
create function public.mkt_audience_rows(p_ws uuid, p_aud jsonb)
  returns table (k text, kind text, first text, last text, email text, shown boolean, st text)
  language sql stable security definer set search_path = ''
as $$
  with a as (
    select coalesce(p_aud ->> 'who', '') as who, public.mkt_arr(p_aud -> 'stages', 20, 16) as stages,
           public.mkt_arr(p_aud -> 'src', 30, 24) as src, public.mkt_arr(p_aud -> 'tags', 50, 30) as tags,
           public.mkt_arr(p_aud -> 'only', 2000, 260) as only_,
           case when coalesce(p_aud ->> 'days', '') ~ '^[0-9]{1,4}$' then (p_aud ->> 'days')::integer end as days
  ), m as (
    select distinct on (coalesce(p.email, p.k)) p.*
      from public.mkt_people(p_ws) p, a
      where (a.who = '' or p.kind = a.who)
        and (cardinality(a.stages) = 0 or p.stage = any (a.stages))
        and (cardinality(a.src) = 0 or p.src = any (a.src))
        and (cardinality(a.tags) = 0 or p.tags && a.tags)
        and (cardinality(a.only_) = 0 or p.k = any (a.only_))
        and (a.days is null or a.days = 0 or p.added >= now() - make_interval(days => a.days))
      order by coalesce(p.email, p.k), (p.kind = 'client') desc, p.added desc
  )
  select m.k, m.kind, m.first, m.last, m.email, m.shown, public.mkt_state(p_ws, m.email) from m;
$$;
revoke all on function public.mkt_audience_rows(uuid, jsonb) from public, anon, authenticated;

-- whether this coach could send a campaign now: 'ok', or the email area's own reason
create function public.mkt_ready(p_ws uuid) returns text
  language plpgsql stable security definer set search_path = ''
as $$
declare
  s public.email_senders;
begin
  if not public.email_on() then return 'email_off'; end if;
  select * into s from public.email_senders x where x.coach_id = p_ws;
  if s.coach_id is null or not s.reply_ok or btrim(s.from_name) = '' or btrim(s.biz) = '' or btrim(s.addr) = '' then
    return 'no_sender';
  end if;
  if coalesce((select x.shared from public.email_state x), '') = '' and not (s.mode = 'own' and s.domain_state = 'ok') then
    return 'email_off';
  end if;
  if not public.email_marketing_on() then return 'marketing_off'; end if;
  if s.paused_at is not null then return 'paused'; end if;
  return 'ok';
end;
$$;
revoke all on function public.mkt_ready(uuid) from public, anon, authenticated;

-- the count before sending: how many it would go to, who is left out and why, and how many days it takes
create function public.mkt_audience(p_aud jsonb) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  j jsonb;
  n integer;
  left_ integer;
  cap integer;
  s public.email_senders;
begin
  if me is null then raise exception 'not signed in'; end if;
  select jsonb_object_agg(y.st, y.n), coalesce(sum(y.n) filter (where y.st = 'ok'), 0)
    into j, n
    from (select r.st, count(*) as n from public.mkt_audience_rows(me, p_aud) r group by r.st) y;
  select * into s from public.email_senders x where x.coach_id = me;
  left_ := case when s.coach_id is null then public.email_limit('shared_first')::integer else public.email_left(me) end;
  cap := case when s.coach_id is not null and s.mode = 'own' and s.domain_state = 'ok' then public.email_limit('own')
              when s.first_sent_on is null or s.first_sent_on > current_date - public.email_limit('shared_days')::integer
                then public.email_limit('shared_first')
              else public.email_limit('shared_after') end;
  return jsonb_build_object('n', n, 'by', coalesce(j, '{}'::jsonb), 'left', left_, 'cap', cap, 'ready', public.mkt_ready(me));
end;
$$;

-- ---------- campaigns ----------
create table public.email_campaigns (
  id         uuid primary key default gen_random_uuid(),
  ws         uuid not null references auth.users on delete cascade,
  name       text not null default '' check (char_length(name) <= 80),
  subject    text not null default '' check (char_length(subject) <= 90),
  preview    text not null default '' check (char_length(preview) <= 120),
  -- heading, text, button, picture, divider: laid out by supabase/functions/_shared/campaign.js, which
  -- escapes every word of them. Nothing here is HTML
  blocks     jsonb not null default '[]'::jsonb
             check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 40 and pg_column_size(blocks) <= 30000),
  fallback   text not null default 'there' check (char_length(fallback) <= 30),
  aud        jsonb not null default '{}'::jsonb check (jsonb_typeof(aud) = 'object' and pg_column_size(aud) <= 60000),
  state      text not null default 'draft' check (state in ('draft', 'scheduled', 'sending', 'sent', 'stopped')),
  send_at    timestamptz,
  tested     text,           -- the version a test was last sent of
  again_of   uuid references public.email_campaigns on delete set null,
  note       text,           -- why a scheduled one could not go, said on its row
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at    timestamptz
);
create index email_campaigns_ws on public.email_campaigns (ws, created_at desc);
create index email_campaigns_due on public.email_campaigns (send_at) where state = 'scheduled';
alter table public.email_campaigns enable row level security;
revoke all on public.email_campaigns from anon, authenticated;

create table public.email_sends (
  id          bigint generated always as identity primary key,
  campaign_id uuid not null references public.email_campaigns on delete cascade,
  email       text not null,
  k           text not null,
  name        text not null default '',
  shown       boolean not null default true,
  state       text not null check (state in ('queued', 'out')),
  why         text,
  queue_id    bigint references public.email_queue on delete set null,
  at          timestamptz not null default now(),
  unique (campaign_id, email)
);
create index email_sends_queue on public.email_sends (queue_id) where queue_id is not null;
alter table public.email_sends enable row level security;
revoke all on public.email_sends from anon, authenticated;

-- the version of the words: a test is of one version, and Send needs a test of the version being sent
create function public.mkt_version(c public.email_campaigns) returns text
  language sql immutable set search_path = ''
as $$
  select md5(c.subject || E'\n' || c.preview || E'\n' || c.fallback || E'\n' || c.blocks::text);
$$;

create function public.mkt_campaign_json(c public.email_campaigns) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'subject', c.subject, 'preview', c.preview, 'blocks', c.blocks,
    'fallback', c.fallback, 'aud', c.aud, 'state', c.state, 'send_at', c.send_at, 'sent_at', c.sent_at,
    'tested', c.tested is not null and c.tested = public.mkt_version(c), 'again_of', c.again_of, 'note', c.note,
    'created_at', c.created_at, 'updated_at', c.updated_at,
    'n', (select jsonb_build_object(
                   'to', count(*) filter (where s.state = 'queued'),
                   'out', count(*) filter (where s.state = 'out'),
                   'gone', count(*) filter (where q.state = 'sent'),
                   'waiting', count(*) filter (where q.state = 'queued'),
                   'delivered', count(*) filter (where q.delivered_at is not null),
                   'bounced', count(*) filter (where q.bounced is not null),
                   'complained', count(*) filter (where q.complained),
                   'unsub', count(*) filter (where q.state = 'sent' and exists (
                              select 1 from public.email_suppress x
                                where x.ws = c.ws and x.email = s.email and x.why = 'unsub' and x.at >= q.sent_at
                                  and not exists (select 1 from public.email_queue z
                                                    where z.ws = c.ws and z.to_email = s.email and z.stream = 'coach'
                                                      and z.state = 'sent' and z.sent_at > q.sent_at and z.sent_at <= x.at))))
            from public.email_sends s left join public.email_queue q on q.id = s.queue_id
            where s.campaign_id = c.id));
$$;
revoke all on function public.mkt_campaign_json(public.email_campaigns) from public, anon, authenticated;

create function public.mkt_campaigns() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  return (select coalesce(jsonb_agg(public.mkt_campaign_json(c) - 'blocks' order by c.created_at desc), '[]'::jsonb)
            from public.email_campaigns c where c.ws = me);
end;
$$;

create function public.mkt_campaign(p_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  return (select public.mkt_campaign_json(c) from public.email_campaigns c where c.id = p_id and c.ws = me);
end;
$$;

-- Save a campaign as the coach works. Only a draft or a scheduled one can change, and changing a scheduled
-- one takes it off the clock: what goes out is always a version the coach has tested.
-- p: { name, subject, preview, blocks, fallback, aud, again_of }
create function public.mkt_campaign_save(p_id uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.email_campaigns;
  before_ text;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_id is null then
    if (select count(*) from public.email_campaigns x where x.ws = me) >= 500 then raise exception 'too_many'; end if;
    insert into public.email_campaigns (ws, again_of)
      values (me, (select x.id from public.email_campaigns x where x.id::text = (p ->> 'again_of') and x.ws = me))
      returning * into c;
  else
    select * into c from public.email_campaigns x where x.id = p_id and x.ws = me for update;
    if c.id is null then raise exception 'not_found'; end if;
    if c.state not in ('draft', 'scheduled') then raise exception 'locked'; end if;
  end if;
  before_ := public.mkt_version(c);
  update public.email_campaigns x set
      name = case when p ? 'name' then left(btrim(coalesce(p ->> 'name', '')), 80) else x.name end,
      subject = case when p ? 'subject' then left(regexp_replace(coalesce(p ->> 'subject', ''), '[\r\n\t]+', ' ', 'g'), 90) else x.subject end,
      preview = case when p ? 'preview' then left(regexp_replace(coalesce(p ->> 'preview', ''), '[\r\n\t]+', ' ', 'g'), 120) else x.preview end,
      fallback = case when p ? 'fallback' then left(regexp_replace(btrim(coalesce(p ->> 'fallback', '')), '[<>{}\r\n]', '', 'g'), 30) else x.fallback end,
      blocks = case when p ? 'blocks' and jsonb_typeof(p -> 'blocks') = 'array' then p -> 'blocks' else x.blocks end,
      aud = case when p ? 'aud' and jsonb_typeof(p -> 'aud') = 'object' then p -> 'aud' else x.aud end,
      updated_at = now()
    where x.id = c.id
    returning * into c;
  if c.state = 'scheduled' and public.mkt_version(c) <> before_ then
    update public.email_campaigns x set state = 'draft', send_at = null, note = null where x.id = c.id returning * into c;
  end if;
  return public.mkt_campaign_json(c);
end;
$$;

create function public.mkt_campaign_delete(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  -- one that has gone, or is going, is kept: it is the record of what was sent to whom
  delete from public.email_campaigns c where c.id = p_id and c.ws = me and c.state in ('draft', 'scheduled');
end;
$$;

-- A test: this version, to the coach's own confirmed reply address and nowhere else, ten a day. It rides the
-- email area's own test kind, which needs no consent and counts toward no limit.
create function public.mkt_campaign_test(p_id uuid) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.email_campaigns;
  s public.email_senders;
  r jsonb;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into c from public.email_campaigns x where x.id = p_id and x.ws = me;
  if c.id is null then raise exception 'not_found'; end if;
  if btrim(c.subject) = '' or jsonb_array_length(c.blocks) = 0 then return jsonb_build_object('no', 'empty'); end if;
  select * into s from public.email_senders x where x.coach_id = me;
  if s.coach_id is null or s.reply_to is null or not s.reply_ok then return jsonb_build_object('no', 'no_sender'); end if;
  if (select count(*) from public.email_queue q
        where q.ws = me and q.kind = 'sender_test' and q.vars ? 'c' and q.created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('no', 'too_many');
  end if;
  r := public.email_add(me, 'sender_test', s.reply_to, jsonb_build_object('c', c.id, 'first', ''),
                        jsonb_build_object('c', c.id, 'at', extract(epoch from clock_timestamp())));
  if r ? 'id' then
    update public.email_campaigns x set tested = public.mkt_version(c) where x.id = c.id;
    return r || jsonb_build_object('to', s.reply_to);
  end if;
  return r;
end;
$$;

-- Queue a campaign to everyone it may go to, and write down everyone it may not with the reason. The group
-- is worked out here, at the moment of sending. A second send of an earlier campaign (again_of) goes only to
-- people the first one did not reach: a soft bounce, a send that failed, or someone who joined the group since.
create function public.mkt_campaign_go(p_id uuid) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.email_campaigns;
  r record;
  a jsonb;
  prev record;
  to_ integer := 0;
  out_ integer := 0;
begin
  select * into c from public.email_campaigns x where x.id = p_id for update;
  if c.id is null or c.state not in ('draft', 'scheduled') then return jsonb_build_object('no', 'locked'); end if;
  for r in select * from public.mkt_audience_rows(c.ws, c.aud) loop
    if r.email is null then continue; end if;
    if c.again_of is not null then
      select s.state as st, q.state as qs, q.bounced into prev
        from public.email_sends s left join public.email_queue q on q.id = s.queue_id
        where s.campaign_id = c.again_of and s.email = r.email;
      -- they got the first one, or it is still on its way to them
      if found and prev.st = 'queued' and prev.qs in ('sent', 'queued') and prev.bounced is null then continue; end if;
    end if;
    a := null;
    if r.st = 'ok' then
      -- a minute and a half on, so the minute's own tick sends them together and not one request each
      a := public.email_add(c.ws, 'campaign', r.email, jsonb_build_object('c', c.id, 'first', r.first),
                            jsonb_build_object('c', c.id), now() + interval '90 seconds');
    end if;
    if a ? 'id' then
      insert into public.email_sends (campaign_id, email, k, name, shown, state, queue_id)
        values (c.id, r.email, r.k, btrim(r.first || ' ' || r.last), r.shown, 'queued', (a ->> 'id')::bigint)
        on conflict (campaign_id, email) do nothing;
      to_ := to_ + 1;
    else
      insert into public.email_sends (campaign_id, email, k, name, shown, state, why)
        values (c.id, r.email, r.k, btrim(r.first || ' ' || r.last), r.shown, 'out', coalesce(a ->> 'no', r.st))
        on conflict (campaign_id, email) do nothing;
      out_ := out_ + 1;
    end if;
  end loop;
  update public.email_campaigns x
    set state = case when to_ = 0 then 'sent' else 'sending' end, sent_at = now(), note = null where x.id = c.id;
  return jsonb_build_object('to', to_, 'out', out_);
end;
$$;
revoke all on function public.mkt_campaign_go(uuid) from public, anon, authenticated;

-- Send now, or at a time. Refused, with the reason, when email is not ready for this coach, when there is no
-- subject or nothing in it, or when no test of this version has gone.
create function public.mkt_campaign_send(p_id uuid, p_at timestamptz default null) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.email_campaigns;
  why text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into c from public.email_campaigns x where x.id = p_id and x.ws = me for update;
  if c.id is null then raise exception 'not_found'; end if;
  if c.state not in ('draft', 'scheduled') then return jsonb_build_object('no', 'locked'); end if;
  if btrim(c.subject) = '' or jsonb_array_length(c.blocks) = 0 then return jsonb_build_object('no', 'empty'); end if;
  why := public.mkt_ready(me);
  if why <> 'ok' then return jsonb_build_object('no', why); end if;
  if c.tested is null or c.tested <> public.mkt_version(c) then return jsonb_build_object('no', 'no_test'); end if;
  if not exists (select 1 from public.mkt_audience_rows(me, c.aud) r where r.st = 'ok') then
    return jsonb_build_object('no', 'nobody');
  end if;
  if p_at is not null and p_at > now() + interval '2 minutes' then
    if p_at > now() + interval '90 days' then return jsonb_build_object('no', 'too_far'); end if;
    update public.email_campaigns x set state = 'scheduled', send_at = p_at, note = null where x.id = c.id;
    return jsonb_build_object('scheduled', p_at);
  end if;
  return public.mkt_campaign_go(c.id);
end;
$$;

-- Take a scheduled one off the clock (it is a draft again), or stop one that is going: what has not gone yet
-- does not go, and what has gone has gone.
create function public.mkt_campaign_cancel(p_id uuid) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.email_campaigns;
  n integer := 0;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into c from public.email_campaigns x where x.id = p_id and x.ws = me for update;
  if c.id is null then raise exception 'not_found'; end if;
  if c.state = 'scheduled' then
    update public.email_campaigns x set state = 'draft', send_at = null, note = null where x.id = c.id;
  elsif c.state = 'sending' then
    with gone as (
      update public.email_queue q set state = 'dropped'
        where q.state = 'queued' and q.id in (select s.queue_id from public.email_sends s where s.campaign_id = c.id)
        returning q.id)
    select count(*) into n from gone;
    update public.email_sends s set state = 'out', why = 'stopped'
      where s.campaign_id = c.id and s.queue_id in (select q.id from public.email_queue q where q.state = 'dropped');
    update public.email_campaigns x set state = 'stopped' where x.id = c.id;
  end if;
  return jsonb_build_object('stopped', n);
end;
$$;

-- who got it and what happened, for the log. A client's address is left out.
create function public.mkt_campaign_log(p_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.email_campaigns;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into c from public.email_campaigns x where x.id = p_id and x.ws = me;
  if c.id is null then raise exception 'not_found'; end if;
  return (select coalesce(jsonb_agg(y.j order by y.name), '[]'::jsonb) from (
    select s.name, jsonb_strip_nulls(jsonb_build_object(
             'k', s.k, 'name', s.name, 'email', case when s.shown then s.email end,
             'st', case when s.state = 'out' then 'out'
                        when q.id is null then 'gone'
                        when q.complained then 'complained'
                        when q.bounced is not null then 'bounced'
                        when q.state = 'queued' then 'waiting'
                        when q.state in ('failed', 'dropped') then 'failed'
                        when exists (select 1 from public.email_suppress x
                                       where x.ws = c.ws and x.email = s.email and x.why = 'unsub' and x.at >= q.sent_at
                                         and not exists (select 1 from public.email_queue z
                                                           where z.ws = c.ws and z.to_email = s.email and z.stream = 'coach'
                                                             and z.state = 'sent' and z.sent_at > q.sent_at and z.sent_at <= x.at))
                          then 'unsub'
                        when q.delivered_at is not null then 'delivered'
                        else 'sent' end,
             'why', s.why, 'at', coalesce(q.sent_at, s.at))) as j
      from public.email_sends s left join public.email_queue q on q.id = s.queue_id
      where s.campaign_id = c.id
      order by s.name limit 5000) y);
end;
$$;

-- ---------- what the `mail` function reads when it lays a campaign out (service role only) ----------
create function public.mkt_campaign_body(p_id uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'subject', c.subject, 'preview', c.preview, 'blocks', c.blocks, 'fallback', c.fallback,
           'coach', coalesce(nullif(btrim(s.from_name), ''), nullif(p.name, ''), ''),
           'slug', p.slug, 'book', to_jsonb(p) ->> 'book', 'brand', p.brand)
    from public.email_campaigns c
    left join public.email_senders s on s.coach_id = c.ws
    left join public.coach_pages p on p.coach_id = c.ws
    where c.id = p_id;
$$;
revoke all on function public.mkt_campaign_body(uuid) from public, anon, authenticated;
grant execute on function public.mkt_campaign_body(uuid) to service_role;

-- the same, for the coach's own preview of their own campaign (what the merge fields would be filled with)
create function public.mkt_fields() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'coach', coalesce((select nullif(btrim(s.from_name), '') from public.email_senders s where s.coach_id = auth.uid()),
                             (select p.name from public.coach_pages p where p.coach_id = auth.uid()), ''),
           'slug', (select p.slug from public.coach_pages p where p.coach_id = auth.uid()),
           'book', (select to_jsonb(p) ->> 'book' from public.coach_pages p where p.coach_id = auth.uid()),
           'brand', (select p.brand from public.coach_pages p where p.coach_id = auth.uid()));
$$;

-- ---------- every minute ----------
create function public.mkt_tick() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.email_campaigns;
  why text;
begin
  -- a scheduled campaign whose time has come goes, if this coach's email is ready and the version was
  -- tested; else it waits, and its row says why
  for c in select x.* from public.email_campaigns x
             where x.state = 'scheduled' and x.send_at <= now() order by x.send_at limit 20 for update skip locked
  loop
    why := public.mkt_ready(c.ws);
    if why = 'ok' and (c.tested is null or c.tested <> public.mkt_version(c)) then why := 'no_test'; end if;
    if why = 'ok' then
      perform public.mkt_campaign_go(c.id);
    elsif c.send_at < now() - interval '3 days' then
      update public.email_campaigns x set state = 'draft', send_at = null, note = why where x.id = c.id;
    else
      update public.email_campaigns x set note = why where x.id = c.id and x.note is distinct from why;
    end if;
  end loop;
  -- one that was going and has nothing left waiting has gone
  update public.email_campaigns x set state = 'sent'
    where x.state = 'sending'
      and not exists (select 1 from public.email_sends s join public.email_queue q on q.id = s.queue_id
                        where s.campaign_id = x.id and q.state = 'queued');
  -- a box ticked and never confirmed is dropped after a fortnight
  delete from public.email_confirms k where k.done_at is null and k.asked_at < now() - interval '14 days';
end;
$$;
revoke all on function public.mkt_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-campaigns', '* * * * *', 'select public.mkt_tick()');
  end if;
end;
$$;

-- ---------- who may call what ----------
do $$
declare
  f text;
begin
  foreach f in array array[
    'mkt_contact(text)', 'mkt_contact_save(jsonb)', 'mkt_contact_delete(text)', 'mkt_import(jsonb)',
    'mkt_audience(jsonb)', 'mkt_campaigns()', 'mkt_campaign(uuid)', 'mkt_campaign_save(uuid, jsonb)',
    'mkt_campaign_delete(uuid)', 'mkt_campaign_test(uuid)', 'mkt_campaign_send(uuid, timestamptz)',
    'mkt_campaign_cancel(uuid)', 'mkt_campaign_log(uuid)', 'mkt_fields()']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['mkt_arr(jsonb, integer, integer)', 'mkt_say_ok(jsonb)', 'mkt_version(public.email_campaigns)',
                           'email_consents_confirm()']
  loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end;
$$;

-- ---------- pictures in an email ----------
-- A mail app fetches a picture with no sign-in, so these are the one kind of file a coach keeps with Ember
-- that anyone holding its address can open. A bucket of its own, for emails only: a coach adds to and
-- removes from their own folder, and Ember keeps no record of who fetched one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('mail-pictures', 'mail-pictures', true, 1048576, array['image/jpeg', 'image/png'])
  on conflict (id) do nothing;
-- how many pictures the caller keeps: asked from the insert rule, which cannot count its own table
create function public.mail_pictures_count() returns bigint
  language sql stable security definer set search_path = ''
as $$
  select count(*) from storage.objects o
   where o.bucket_id = 'mail-pictures' and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;
revoke all on function public.mail_pictures_count() from public, anon;
grant execute on function public.mail_pictures_count() to authenticated;
create policy "mail pictures: a coach adds to their own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'mail-pictures' and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.mail_pictures_count() < 300);
-- listed by their owner only, so that deleting an account can remove them
create policy "mail pictures: a coach lists their own" on storage.objects
  for select to authenticated
  using (bucket_id = 'mail-pictures' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "mail pictures: a coach removes their own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'mail-pictures' and (storage.foldername(name))[1] = (select auth.uid())::text);
