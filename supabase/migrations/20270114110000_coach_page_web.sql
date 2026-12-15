-- A coach's page on the web (build thread 3, Marketing M1 to M3, M7, M10 to M13, M15, M16, M20, M23 to M29;
-- Peter's approval of "Coach page on the web: the plan", 15 December 2026).
--
-- The page is served as plain HTML at embertrain.com/<address> by the site's Worker (site/src/worker.js),
-- which reads it through coach_page_web(): open to anyone, and it returns only a published page's public
-- fields. An enquiry from the page's form goes through the `page` server function to coach_page_enquire()
-- (server only), which makes the lead through the Sales area's own function and records consent through the
-- email area's. Nobody reads these tables directly except the coach their own rows.
--
-- Switched off: no page is shown to the public until the owner turns public pages on (ember_settings
-- 'pages_public'), which he does once he has approved the form's wording. Until then a coach sees their
-- page through Preview, with a key that lasts an hour.
--
-- Counts are Ember's own: a visit is coach, link, day and a number. Nothing about a visitor is kept: no
-- address of the network, no cookie, no device. The limit on sends uses a scrambled form of the network
-- address, made by the server function with a key that changes daily, kept for an hour and then deleted.

-- ---------- the page ----------
alter table public.coach_pages
  add column state     text not null default 'draft' check (state in ('draft', 'published')),
  add column headline  text not null default '' check (char_length(headline) <= 80),
  add column sub       text not null default '' check (char_length(sub) <= 160),
  add column who       text not null default '' check (char_length(who) <= 400),
  add column ord       text[] not null default '{about,who,offers,how}'
                       check (cardinality(ord) <= 4 and ord <@ array['about', 'who', 'offers', 'how']),
  add column cover     text check (cover is null or cover ~ '^[0-9a-f-]{36}/[a-z0-9]{8,40}\.(jpg|webp)$'),
  add column seo_title text not null default '' check (char_length(seo_title) <= 70),
  add column seo_desc  text not null default '' check (char_length(seo_desc) <= 160),
  add column listed    boolean not null default true,
  add column thanks    text not null default '' check (char_length(thanks) <= 200),
  add column published_at timestamptz;
-- Pages made before today were shown only inside the app, to people signed in. Putting one on the open web is
-- a new step, so every page starts as a draft and its coach publishes it.

-- Addresses nobody can take: Ember's own pages, the site's files, and words kept for later.
create function public.coach_page_reserved(p_slug text) returns boolean
  language sql immutable set search_path = ''
as $$
  select lower(btrim(coalesce(p_slug, ''))) = any (array[
    'app', 'api', 'login', 'signin', 'sign-in', 'signup', 'sign-up', 'logout', 'account', 'admin', 'help',
    'support', 'pricing', 'prices', 'plans', 'privacy', 'terms', 'legal', 'cookies', 'about', 'contact',
    'blog', 'news', 'press', 'jobs', 'careers', 'launch', 'playbook', 'links', 'coaches', 'coach', 'clients',
    'ember', 'embertrain', 'ember-train', 'team', 'teams', 'download', 'downloads', 'static', 'assets', 'img',
    'images', 'fonts', 'index', 'sitemap', 'robots', 'favicon', 'icon', 'sw', 'manifest', 'www', 'mail',
    'email', 'unsubscribe', 'pay', 'checkout', 'billing', 'lead', 'leads', 'book', 'booking', 'join',
    'invite', 'start', 'home', 'search', 'settings', 'status', 'security', 'well-known', 'partners',
    'affiliates', 'referral', 'referrals', 'challenge', 'challenges', 'community', 'waitlist', 'pages',
    'page', 'preview', 'enquire', 'enquiry', 'enquiries', 'apply', 'c', 'r', 'p', 's', 'u', 'l'
  ]);
$$;

-- An address a coach gave up points at their new one for 90 days, then is free again.
create table public.coach_page_moves (
  slug     text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  coach_id uuid not null references auth.users on delete cascade,
  until    timestamptz not null
);
alter table public.coach_page_moves enable row level security;
revoke all on public.coach_page_moves from anon, authenticated;

create function public.coach_page_check() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.slug is distinct from old.slug or tg_op = 'INSERT' then
    if public.coach_page_reserved(new.slug) then raise exception 'reserved' using errcode = '23514'; end if;
    if exists (select 1 from public.coach_page_moves m
                where m.slug = new.slug and m.coach_id <> new.coach_id and m.until > now()) then
      raise exception 'taken' using errcode = '23505';
    end if;
    delete from public.coach_page_moves m where m.slug = new.slug;
    if tg_op = 'UPDATE' and old.slug is not null then
      insert into public.coach_page_moves (slug, coach_id, until) values (old.slug, new.coach_id, now() + interval '90 days')
        on conflict (slug) do update set coach_id = excluded.coach_id, until = excluded.until;
    end if;
  end if;
  if new.state = 'published' and (tg_op = 'INSERT' or old.state is distinct from 'published') then
    new.published_at := now();
  end if;
  return new;
end;
$$;
create trigger coach_page_check before insert or update on public.coach_pages
  for each row execute function public.coach_page_check();

-- ---------- tracked links ----------
-- A link a coach shares: embertrain.com/<address>?s=<code>. The channel is one of the source keys the Sales
-- area's leads use (agreed with the Sales thread and the site's own source tags, 15 December 2026).
create function public.coach_page_channels() returns text[]
  language sql immutable set search_path = ''
as $$
  select array['ig', 'tt', 'fb', 'yt', 'wa', 'li', 'email', 'partner', 'client', 'ref', 'friend', 'gym', 'search',
               'social', 'event', 'ad', 'qr', 'story', 'post', 'bio', 'other'];
$$;

create table public.coach_page_links (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null default auth.uid() references auth.users on delete cascade,
  code       text not null check (code ~ '^[a-z0-9][a-z0-9-]{0,23}$'),
  label      text not null check (char_length(btrim(label)) between 1 and 40),
  ch         text not null default 'other' check (ch = any (public.coach_page_channels())),
  gone       boolean not null default false,
  created_at timestamptz not null default now(),
  unique (coach_id, code)
);
alter table public.coach_page_links enable row level security;
create policy "a coach keeps their own links" on public.coach_page_links
  for all to authenticated using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
revoke all on public.coach_page_links from anon;
grant select, insert, update, delete on public.coach_page_links to authenticated;

create function public.coach_page_links_cap() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.coach_page_links l where l.coach_id = new.coach_id) >= 200 then
    raise exception 'too_many_links' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger coach_page_links_cap before insert on public.coach_page_links
  for each row execute function public.coach_page_links_cap();

-- ---------- visits ----------
-- '' is a visit with no tracked link. Written only by coach_page_count; the coach reads their own.
create table public.coach_page_visits (
  coach_id uuid not null references auth.users on delete cascade,
  code     text not null default '',
  day      date not null,
  n        integer not null default 0,
  primary key (coach_id, code, day)
);
alter table public.coach_page_visits enable row level security;
create policy "a coach reads their own visits" on public.coach_page_visits
  for select to authenticated using (coach_id = (select auth.uid()));
revoke all on public.coach_page_visits from anon, authenticated;
grant select on public.coach_page_visits to authenticated;

-- ---------- the switch, and preview keys ----------
insert into public.ember_settings (key, value) values ('pages_public', 'false'::jsonb) on conflict (key) do nothing;

create function public.coach_pages_public() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.value = 'true'::jsonb from public.ember_settings s where s.key = 'pages_public'), false);
$$;
revoke all on function public.coach_pages_public() from public;
grant execute on function public.coach_pages_public() to anon, authenticated;

-- An Ember admin turns public pages on once the owner has approved the form's wording.
create function public.coach_pages_public_set(p_on boolean) returns boolean
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  insert into public.ember_settings (key, value, updated_at) values ('pages_public', to_jsonb(coalesce(p_on, false)), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  return coalesce(p_on, false);
end;
$$;
revoke all on function public.coach_pages_public_set(boolean) from public, anon;
grant execute on function public.coach_pages_public_set(boolean) to authenticated;

create table public.coach_page_previews (
  coach_id uuid primary key references auth.users on delete cascade,
  key_hash text not null,
  until    timestamptz not null
);
alter table public.coach_page_previews enable row level security;
revoke all on public.coach_page_previews from anon, authenticated;

-- A key that shows the coach's own page, in any state, for an hour. A new key replaces the old.
create function public.coach_page_preview_key() returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  k text := encode(extensions.gen_random_bytes(18), 'hex');
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.coach_pages p where p.coach_id = me) then raise exception 'no_page'; end if;
  insert into public.coach_page_previews (coach_id, key_hash, until)
    values (me, encode(extensions.digest(k, 'sha256'), 'hex'), now() + interval '1 hour')
    on conflict (coach_id) do update set key_hash = excluded.key_hash, until = excluded.until;
  return k;
end;
$$;
revoke all on function public.coach_page_preview_key() from public, anon;
grant execute on function public.coach_page_preview_key() to authenticated;

-- ---------- what anyone may read ----------
-- The page as a visitor sees it, or {moved: <address>} for an address given up in the last 90 days, or null.
-- With a valid preview key, the coach's own page in any state, marked preview.
create function public.coach_page_web(p_slug text, p_key text default null) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  s text := lower(btrim(coalesce(p_slug, '')));
  p public.coach_pages;
  prev boolean := false;
  m public.coach_page_moves;
begin
  if s !~ '^[a-z0-9][a-z0-9-]{2,29}$' then return null; end if;
  select * into p from public.coach_pages x where x.slug = s;
  if p.coach_id is null then
    select * into m from public.coach_page_moves x where x.slug = s and x.until > now();
    if m.coach_id is null then return null; end if;
    select * into p from public.coach_pages x where x.coach_id = m.coach_id;
    if p.coach_id is null or p.state <> 'published' or not public.coach_pages_public() then return null; end if;
    return jsonb_build_object('moved', p.slug);
  end if;
  if coalesce(p_key, '') <> '' then
    prev := exists (select 1 from public.coach_page_previews v
                     where v.coach_id = p.coach_id and v.until > now()
                       and v.key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex'));
  end if;
  if not prev and (p.state <> 'published' or not public.coach_pages_public()) then return null; end if;
  return jsonb_build_object(
    'slug', p.slug, 'name', p.name, 'headline', p.headline, 'sub', p.sub, 'about', p.about, 'who', p.who,
    'offers', p.offers, 'how', p.how, 'ord', to_jsonb(p.ord), 'book', p.book, 'brand', p.brand,
    'photo', p.photo, 'cover', p.cover, 'seo_title', p.seo_title, 'seo_desc', p.seo_desc,
    'listed', p.listed, 'open', p.open, 'thanks', p.thanks, 'state', p.state,
    'updated', coalesce(p.updated_at, p.published_at), 'preview', prev);
end;
$$;
revoke all on function public.coach_page_web(text, text) from public;
grant execute on function public.coach_page_web(text, text) to anon, authenticated;

-- One visit, counted against the link when the code is one of the coach's links, else against no link.
-- Only for a published page while public pages are on. Nothing about the visitor is passed or kept.
create function public.coach_page_count(p_slug text, p_code text default '') returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  p public.coach_pages;
  c text := lower(btrim(coalesce(p_code, '')));
begin
  if not public.coach_pages_public() then return; end if;
  select * into p from public.coach_pages x where x.slug = lower(btrim(coalesce(p_slug, ''))) and x.state = 'published';
  if p.coach_id is null then return; end if;
  if c = '' or not exists (select 1 from public.coach_page_links l
                            where l.coach_id = p.coach_id and l.code = c and not l.gone) then
    c := '';
  end if;
  -- anyone can call this, so a page counts 5,000 visits a day at most: past that a reload loop adds nothing
  if (select coalesce(sum(v.n), 0) from public.coach_page_visits v
       where v.coach_id = p.coach_id and v.day = (now() at time zone 'Europe/Dublin')::date) >= 5000 then
    return;
  end if;
  insert into public.coach_page_visits (coach_id, code, day, n)
    values (p.coach_id, c, (now() at time zone 'Europe/Dublin')::date, 1)
    on conflict (coach_id, code, day) do update set n = public.coach_page_visits.n + 1;
end;
$$;
revoke all on function public.coach_page_count(text, text) from public;
grant execute on function public.coach_page_count(text, text) to anon, authenticated;

-- The addresses for Ember's sitemap: published pages whose coach lets search engines list them.
-- A coach's own figures by link since a day: visits, and leads whose first source was that link (the lead's
-- src_tag is the link's code; '' is the page reached with no link, a lead with src 'page'). Leads are counted
-- only where the Sales area's table is in place, and only the coach's own.
create function public.coach_page_figs(p_from date) returns table (code text, visits bigint, leads bigint)
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if to_regclass('public.coach_leads') is null then
    return query select v.code, sum(v.n)::bigint, 0::bigint
      from public.coach_page_visits v where v.coach_id = auth.uid() and v.day >= p_from group by v.code;
    return;
  end if;
  return query execute $q$
    with v as (
      select x.code, sum(x.n) n from public.coach_page_visits x
       where x.coach_id = $1 and x.day >= $2 group by x.code
    ), l as (
      select case when y.src = 'page' then '' else y.src_tag end code, count(*) n from public.coach_leads y
       where y.ws = $1 and y.created_at >= $2
         and (y.src = 'page' or y.src_tag in (select k.code from public.coach_page_links k where k.coach_id = $1))
       group by 1
    )
    select coalesce(v.code, l.code), coalesce(v.n, 0)::bigint, coalesce(l.n, 0)::bigint
      from v full join l on l.code = v.code $q$
    using auth.uid(), p_from;
end;
$$;
revoke all on function public.coach_page_figs(date) from public, anon;
grant execute on function public.coach_page_figs(date) to authenticated;

create function public.coach_page_sitemap() returns table (slug text, updated timestamptz)
  language sql stable security definer set search_path = ''
as $$
  select p.slug, coalesce(p.updated_at, p.published_at) from public.coach_pages p
   where public.coach_pages_public() and p.state = 'published' and p.listed
   order by p.slug limit 5000;
$$;
revoke all on function public.coach_page_sitemap() from public;
grant execute on function public.coach_page_sitemap() to anon, authenticated;

-- ---------- an enquiry ----------
-- Counts for the limits: k is 'n:<scrambled network address>' (five an hour) or 'p:<coach>' (sixty a day).
create table public.coach_page_limits (
  k     text not null,
  until timestamptz not null,
  n     integer not null default 0,
  primary key (k)
);
alter table public.coach_page_limits enable row level security;
revoke all on public.coach_page_limits from anon, authenticated;

create function public.coach_page_limit(p_k text, p_for interval, p_max integer) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  got integer;
begin
  delete from public.coach_page_limits l where l.until < now();
  insert into public.coach_page_limits (k, until, n) values (p_k, now() + p_for, 1)
    on conflict (k) do update set n = public.coach_page_limits.n + 1
    returning n into got;
  return got <= p_max;
end;
$$;
revoke all on function public.coach_page_limit(text, interval, integer) from public, anon, authenticated;

-- The scrambled network address goes when its hour is up, not only when the next enquiry arrives: the schedule
-- clears what has run out every quarter of an hour (where pg_cron is on, as it is on the hosted project).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('ember-page-limits', '*/15 * * * *', 'delete from public.coach_page_limits where until < now()');
  end if;
end;
$$;

-- The form's wording version. A new version of the words gets a new name, so every consent record says which
-- words were shown.
create function public.coach_page_form_v() returns text
  language sql immutable set search_path = ''
as $$ select 'enquiry-1'::text; $$;

-- Called only by the `page` server function, after its own checks. p: first, last, email, phone, note, heard,
-- by, s (the link's code), utm {source, campaign} (only read where there is no link; already mapped to a
-- source key by the server function as utm.src), news (the separate marketing box), tz.
-- Answers {ok, first, thanks, book} or raises: not_found, closed, too_many, no_name, no_email, bad_name,
-- sales_off (the Sales area's function is not there yet).
create function public.coach_page_enquire(p_slug text, p jsonb, p_net text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  pg public.coach_pages;
  lk public.coach_page_links;
  first_ text := left(btrim(coalesce(p ->> 'first', '')), 40);
  last_ text := left(btrim(coalesce(p ->> 'last', '')), 40);
  email_ text := lower(btrim(coalesce(p ->> 'email', '')));
  lcode text := lower(btrim(coalesce(p ->> 's', '')));
  heard text := coalesce(p ->> 'heard', '');
  src text := '';
  tag text := '';
  utm jsonb := '{}'::jsonb;
  lead uuid;
  v text := public.coach_page_form_v();
  has_kind boolean := false;
begin
  if not public.coach_pages_public() then raise exception 'not_found'; end if;
  select * into pg from public.coach_pages x where x.slug = lower(btrim(coalesce(p_slug, ''))) and x.state = 'published';
  if pg.coach_id is null then raise exception 'not_found'; end if;
  if not pg.open then raise exception 'closed'; end if;
  if first_ = '' then raise exception 'no_name'; end if;
  if first_ ~* '(https?:|www\.|://|<|>|@)' or last_ ~* '(https?:|www\.|://|<|>|@)' then raise exception 'bad_name'; end if;
  if email_ !~ '^[^@\s<>",;:()\\]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
     or char_length(email_) > 120 then
    raise exception 'no_email';
  end if;
  -- five sends an hour from one network, sixty a day to one page
  if coalesce(p_net, '') <> '' and not public.coach_page_limit('n:' || left(p_net, 64), interval '1 hour', 5) then
    raise exception 'too_many';
  end if;
  if not public.coach_page_limit('p:' || pg.coach_id::text, interval '1 day', 60) then raise exception 'too_many'; end if;

  if lcode <> '' then
    select * into lk from public.coach_page_links l where l.coach_id = pg.coach_id and l.code = lcode and not l.gone;
  end if;
  if lk.id is not null then
    src := lk.ch; tag := lk.code;
  elsif jsonb_typeof(p -> 'utm') = 'object' then
    utm := jsonb_build_object('source', left(coalesce(p -> 'utm' ->> 'source', ''), 40),
                              'campaign', left(coalesce(p -> 'utm' ->> 'campaign', ''), 40));
    if coalesce(p -> 'utm' ->> 'src', '') = any (public.coach_page_channels()) then src := p -> 'utm' ->> 'src'; end if;
    tag := left(regexp_replace(lower(coalesce(p -> 'utm' ->> 'campaign', '')), '[^a-z0-9_.-]+', '-', 'g'), 40);
  end if;
  if heard not in ('social', 'friend', 'gym', 'search', 'other') then heard := ''; end if;

  if to_regprocedure('public.sales_lead_inbound(uuid, jsonb)') is null then raise exception 'sales_off'; end if;
  execute 'select public.sales_lead_inbound($1, $2)' into lead using pg.coach_id, jsonb_strip_nulls(jsonb_build_object(
    'first', first_, 'last', last_, 'email', email_,
    'phone', left(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+() -]', '', 'g'), 24),
    'note', left(btrim(coalesce(p ->> 'note', '')), 800),
    'src', src, 'tag', tag, 'heard', heard, 'by', left(btrim(coalesce(p ->> 'by', '')), 40),
    'utm', case when utm = '{}'::jsonb then null else utm end, 'v', v,
    'tz', left(coalesce(p ->> 'tz', ''), 40),
    'consent', jsonb_build_object('reply', true, 'news', coalesce((p ->> 'news')::boolean, false), 'v', v,
                                  'page', pg.slug, 'at', now())));

  -- the consent records, through the email area's own function where it is in place
  if to_regprocedure('public.email_consent_put(uuid, text, text, text, text, jsonb, boolean)') is not null then
    execute 'select public.email_consent_put($1, $2, ''reply'', ''form'', $3, $4, true)'
      using pg.coach_id, email_, v, jsonb_build_object('page', pg.slug, 'link', lcode, 'lead', lead);
    if coalesce((p ->> 'news')::boolean, false) then
      execute 'select public.email_consent_put($1, $2, ''marketing'', ''form'', $3, $4, true)'
        using pg.coach_id, email_, v, jsonb_build_object('page', pg.slug, 'link', lcode, 'lead', lead);
    end if;
  end if;

  -- one confirmation in fixed words: the Sales area's kind 'enquiry' (its round 2), queued only once that kind
  -- exists; it goes once sending is on
  if to_regprocedure('public.email_add(uuid, text, text, jsonb, jsonb, timestamptz)') is not null
     and to_regprocedure('public.email_kinds()') is not null then
    execute 'select exists (select 1 from public.email_kinds() k where k.kind = ''enquiry'')' into has_kind;
  end if;
  if has_kind then
    begin
      execute 'select public.email_add($1, ''enquiry'', $2, $3, $4)'
        using pg.coach_id, email_,
              jsonb_build_object('first', first_, 'coach', pg.name, 'link', 'https://embertrain.com/' || pg.slug),
              jsonb_build_object('lead', lead);
    exception when others then
      raise warning 'coach_page_enquire: email %', sqlerrm;
    end;
  end if;

  return jsonb_build_object('ok', true, 'first', first_, 'thanks', pg.thanks, 'book', pg.book, 'name', pg.name);
end;
$$;
revoke all on function public.coach_page_enquire(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.coach_page_enquire(text, jsonb, text) to service_role;

-- ---------- the cover picture ----------
-- One wide picture a coach, shown on their page. A bucket of its own that holds only covers, read through
-- embertrain.com (the Worker), written by the coach into their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('page-covers', 'page-covers', true, 2097152, array['image/jpeg', 'image/webp'])
  on conflict (id) do nothing;
create policy "a coach puts their own cover" on storage.objects
  for insert to authenticated with check (bucket_id = 'page-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "a coach changes their own cover" on storage.objects
  for update to authenticated using (bucket_id = 'page-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "a coach removes their own cover" on storage.objects
  for delete to authenticated using (bucket_id = 'page-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
