-- A coach's page, deepened (build thread 38, Marketing M4 to M6, M14, M17, M19, M22; Peter's approval of
-- "Coach page, deepened: the plan", 15 December 2026, as recommended).
--
-- Adds to the page that 20270114100000_coach_page_web.sql put on the web:
--   offers as cards with the coach's own "from" figure (plans), FAQs (faqs), results the coach enters that a
--   client has agreed to in the app (coach_page_results), a team's Coaches section (coach_team_members.listed),
--   lead magnets behind a short form with a seven-day download link (coach_page_magnets, coach_page_dl_keys),
--   and forms with an address of their own (coach_page_forms).
-- Everything here is shown only where the page is: a published page while public pages are on.
--
-- The rules kept:
--   * a result is the coach's words, shown under "Not checked by Ember", and only while the client it is about
--     has said yes in the app to exactly those words; a client takes it back at any time and it is gone at once;
--     the coaching ending takes it off too. No photo, no rating, no review count.
--   * the "from" figure is the coach's own text; Ember works nothing out and sells nothing. The phone apps do
--     not draw it (the app's own rule; the web page is not in the apps).
--   * a lead magnet's file stays in the private coach-files bucket. A visitor is given a key that names one
--     magnet and lasts seven days; each use of it makes a six-hour link to the file through the `page` server
--     function. Only the key's hash is kept.
--   * a form on its own asks no health question and is never a health screening: its questions are short text,
--     one choice or yes or no, written by the coach, up to five.
--   * nothing about a visitor is kept beyond what they send; downloads are a number by magnet and day.

-- ---------- the page's new parts ----------
alter table public.coach_pages
  add column plans jsonb not null default '[]'::jsonb
    check (jsonb_typeof(plans) = 'array' and jsonb_array_length(plans) <= 3 and pg_column_size(plans) <= 6000),
  add column faqs jsonb not null default '[]'::jsonb
    check (jsonb_typeof(faqs) = 'array' and jsonb_array_length(faqs) <= 10 and pg_column_size(faqs) <= 12000);

-- the sections the coach can order: the four from before, and results, FAQs and a team's coaches
alter table public.coach_pages drop constraint if exists coach_pages_ord_check;
alter table public.coach_pages add constraint coach_pages_ord_check
  check (cardinality(ord) <= 7 and ord <@ array['about', 'who', 'offers', 'how', 'results', 'faqs', 'team']);

-- An offer: {n name (40), l line (120), pts [up to six, 80 each], from (30, the coach's own words)}.
-- A FAQ: {q (120), a (600)}. Checked here so nothing longer is ever served.
create function public.coach_page_parts_ok(p_plans jsonb, p_faqs jsonb) returns boolean
  language sql immutable set search_path = ''
as $$
  select not exists (
      select 1 from jsonb_array_elements(p_plans) o
       where jsonb_typeof(o) <> 'object'
          or char_length(btrim(coalesce(o ->> 'n', ''))) not between 1 and 40
          or char_length(coalesce(o ->> 'l', '')) > 120
          or char_length(coalesce(o ->> 'from', '')) > 30
          or (o ? 'pts' and (jsonb_typeof(o -> 'pts') <> 'array' or jsonb_array_length(o -> 'pts') > 6
               or exists (select 1 from jsonb_array_elements(o -> 'pts') t
                           where jsonb_typeof(t) <> 'string' or char_length(t #>> '{}') > 80))))
     and not exists (
      select 1 from jsonb_array_elements(p_faqs) f
       where jsonb_typeof(f) <> 'object'
          or char_length(btrim(coalesce(f ->> 'q', ''))) not between 1 and 120
          or char_length(coalesce(f ->> 'a', '')) > 600);
$$;
alter table public.coach_pages add constraint coach_pages_parts_ok check (public.coach_page_parts_ok(plans, faqs));

-- ---------- results, each agreed to by its client ----------
-- The coach writes a result about one of their clients exactly as it will read and asks; the client sees those
-- words in the coach's box and answers. Changing the words asks again. Only state 'yes' is ever shown.
create table public.coach_page_results (
  id          uuid primary key default gen_random_uuid(),
  coach_id    uuid not null references auth.users on delete cascade,
  link_id     uuid not null references public.coach_links on delete cascade,
  words       text not null check (char_length(btrim(words)) between 1 and 200),
  who         text not null default '' check (char_length(who) <= 40), -- a first name, or '' for "A client"
  fig         text not null default '' check (char_length(fig) <= 30),  -- the coach's own figure, as typed
  state       text not null default 'asked' check (state in ('asked', 'yes', 'no', 'back')),
  pos         integer not null default 0,
  asked_at    timestamptz not null default now(),
  answered_at timestamptz
);
create index coach_page_results_coach on public.coach_page_results (coach_id, pos);
create index coach_page_results_link on public.coach_page_results (link_id, state);
alter table public.coach_page_results enable row level security;
revoke all on public.coach_page_results from anon, authenticated;
-- everything goes through the functions below

-- A coach's results with where each stands. A 'no' is shown to the coach as waiting: the client's answer is
-- not passed back as a refusal.
create function public.coach_results_mine() returns table (
  id uuid, link_id uuid, client text, words text, who text, fig text, state text, pos integer, asked_at timestamptz)
  language sql stable security definer set search_path = ''
as $$
  select r.id, r.link_id, l.client_name, r.words, r.who, r.fig,
         case when r.state = 'no' then 'asked' else r.state end,
         r.pos, r.asked_at
    from public.coach_page_results r
    join public.coach_links l on l.id = r.link_id
   where r.coach_id = (select auth.uid())
   order by r.pos, r.asked_at;
$$;
revoke all on function public.coach_results_mine() from public, anon;
grant execute on function public.coach_results_mine() to authenticated;

-- Ask (p_id null) or change and ask again. Up to six. Only for an active link of the coach's own.
create function public.coach_result_put(p_id uuid, p_link uuid, p_words text, p_who text, p_fig text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  lk public.coach_links;
  w text := btrim(coalesce(p_words, ''));
  nm text := left(btrim(coalesce(p_who, '')), 40);
  f text := left(btrim(coalesce(p_fig, '')), 30);
  rid uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into lk from public.coach_links l where l.id = p_link and l.coach_id = me and l.status = 'active';
  if lk.id is null or lk.client_id is null then raise exception 'not_your_client'; end if;
  if lk.client_id = me then raise exception 'not_your_client'; end if; -- nobody vouches for themselves
  if char_length(w) not between 1 and 200 then raise exception 'bad_words'; end if;
  if w ~* '(https?:|www\.|<|>)' or nm ~* '(https?:|www\.|<|>|@)' then raise exception 'bad_words'; end if;
  if p_id is null then
    if (select count(*) from public.coach_page_results r where r.coach_id = me) >= 6 then raise exception 'too_many'; end if;
    insert into public.coach_page_results (coach_id, link_id, words, who, fig, pos)
      values (me, lk.id, w, nm, f, coalesce((select max(pos) + 1 from public.coach_page_results r where r.coach_id = me), 0))
      returning id into rid;
  else
    update public.coach_page_results r
       set link_id = lk.id, words = w, who = nm, fig = f, state = 'asked', asked_at = now(), answered_at = null
     where r.id = p_id and r.coach_id = me
     returning r.id into rid;
    if rid is null then raise exception 'not_found'; end if;
  end if;
  return rid;
end;
$$;
revoke all on function public.coach_result_put(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.coach_result_put(uuid, uuid, text, text, text) to authenticated;

create function public.coach_result_drop(p_id uuid) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.coach_page_results r where r.id = p_id and r.coach_id = (select auth.uid());
$$;
revoke all on function public.coach_result_drop(uuid) from public, anon;
grant execute on function public.coach_result_drop(uuid) to authenticated;

create function public.coach_results_order(p_ids uuid[]) returns void
  language sql security definer set search_path = ''
as $$
  update public.coach_page_results r set pos = x.i - 1
    from unnest(p_ids) with ordinality as x(id, i)
   where r.id = x.id and r.coach_id = (select auth.uid());
$$;
revoke all on function public.coach_results_order(uuid[]) from public, anon;
grant execute on function public.coach_results_order(uuid[]) to authenticated;

-- The client's side: every result about them, on a link of their own, with exactly the words that would show.
create function public.coach_results_about_me() returns table (
  id uuid, coach text, words text, who text, fig text, state text, asked_at timestamptz, slug text)
  language sql stable security definer set search_path = ''
as $$
  select r.id, l.coach_name, r.words, r.who, r.fig, r.state, r.asked_at, p.slug
    from public.coach_page_results r
    join public.coach_links l on l.id = r.link_id
    left join public.coach_pages p on p.coach_id = r.coach_id
   where l.client_id = (select auth.uid()) and l.status in ('active', 'paused')
   order by r.asked_at desc;
$$;
revoke all on function public.coach_results_about_me() from public, anon;
grant execute on function public.coach_results_about_me() to authenticated;

-- The client answers yes or no, or takes a yes back ('back'). The yes is recorded as their consent, with the
-- words they saw, through the email area's records where they are in place (what 'win', how 'app').
create function public.coach_result_answer(p_id uuid, p_say text) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  r public.coach_page_results;
  lk public.coach_links;
  addr text;
  st text := case p_say when 'yes' then 'yes' when 'no' then 'no' when 'back' then 'back' end;
begin
  if me is null or st is null then raise exception 'bad_request'; end if;
  select x.* into r from public.coach_page_results x
    join public.coach_links l on l.id = x.link_id
   where x.id = p_id and l.client_id = me;
  if r.id is null then raise exception 'not_found'; end if;
  select * into lk from public.coach_links l where l.id = r.link_id;
  if st = 'yes' and lk.status <> 'active' then raise exception 'not_found'; end if;
  if st = 'back' and r.state <> 'yes' then st := 'no'; end if;
  update public.coach_page_results x set state = st, answered_at = now() where x.id = r.id;
  select u.email into addr from auth.users u where u.id = me;
  if addr is not null and st in ('yes', 'back')
     and to_regprocedure('public.email_consent_put(uuid, text, text, text, text, jsonb, boolean)') is not null then
    execute 'select public.email_consent_put($1, $2, ''win'', ''app'', $3, $4, $5)'
      using r.coach_id, addr, public.coach_result_ask_v(),
            jsonb_build_object('result', r.id, 'link', r.link_id, 'shown', r.words, 'who', r.who, 'fig', r.fig,
                               'where', 'page'),
            st = 'yes';
  end if;
  return st;
end;
$$;
revoke all on function public.coach_result_answer(uuid, text) from public, anon;
grant execute on function public.coach_result_answer(uuid, text) to authenticated;

-- The version of the words a client reads when asked; a change of the words is a new version.
create function public.coach_result_ask_v() returns text
  language sql immutable set search_path = ''
as $$ select 'result-ask-1'::text; $$;

-- The coaching ending, or the client stopping sharing for good, takes their results off the page.
create function public.coach_results_end() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'ended' and old.status <> 'ended' then
    update public.coach_page_results r set state = 'back', answered_at = now()
     where r.link_id = new.id and r.state in ('asked', 'yes');
  end if;
  return new;
end;
$$;
create trigger coach_results_end after update of status on public.coach_links
  for each row execute function public.coach_results_end();

-- ---------- a team's page ----------
-- Each coach in a team chooses whether their name and photo are on the owner's page, with one line.
alter table public.coach_team_members
  add column listed boolean not null default false,
  add column line   text not null default '' check (char_length(line) <= 120);

create function public.coach_team_list_me(p_on boolean, p_line text) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  update public.coach_team_members m
     set listed = coalesce(p_on, false), line = left(btrim(coalesce(p_line, '')), 120)
   where m.coach_id = (select auth.uid()) and m.status = 'active';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_in_team'; end if;
  return coalesce(p_on, false);
end;
$$;
revoke all on function public.coach_team_list_me(boolean, text) from public, anon;
grant execute on function public.coach_team_list_me(boolean, text) to authenticated;

create function public.coach_team_listing() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('listed', m.listed, 'line', m.line, 'team', t.name, 'owner', t.owner_name,
                            'slug', (select p.slug from public.coach_pages p where p.coach_id = t.owner_id))
    from public.coach_team_members m join public.coach_teams t on t.id = m.team_id
   where m.coach_id = (select auth.uid()) and m.status = 'active';
$$;
revoke all on function public.coach_team_listing() from public, anon;
grant execute on function public.coach_team_listing() to authenticated;

-- The coaches a team's page lists: joined, and each switched it on for themselves. Their own page's name and
-- photo where they have one, else the name they joined under.
create function public.coach_page_team(p_owner uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', coalesce(nullif(p.name, ''), m.name), 'photo', p.photo, 'line', m.line)
           order by m.joined_at), '[]'::jsonb)
    from public.coach_teams t
    join public.coach_team_members m on m.team_id = t.id and m.status = 'active' and m.listed
    left join public.coach_pages p on p.coach_id = m.coach_id
   where t.owner_id = p_owner and m.coach_id <> p_owner
     and char_length(coalesce(nullif(p.name, ''), m.name)) > 0;
$$;
revoke all on function public.coach_page_team(uuid) from public, anon, authenticated;

-- ---------- lead magnets and forms on their own ----------
-- Both live at embertrain.com/<page>/<code>. A code is the coach's own, unique among their magnets and forms.
create function public.coach_page_code_ok(p text) returns boolean
  language sql immutable set search_path = ''
as $$
  select coalesce(p, '') ~ '^[a-z0-9][a-z0-9-]{1,39}$' and p not in ('enquire', 'thanks', 'download', '_c', '_d', '_p');
$$;

create table public.coach_page_magnets (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null references auth.users on delete cascade,
  code       text not null check (public.coach_page_code_ok(code)),
  title      text not null check (char_length(btrim(title)) between 1 and 80),
  line       text not null default '' check (char_length(line) <= 200),
  path       text check (path is null or (path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$')),
  file_name  text not null default '' check (char_length(file_name) <= 120),
  live       boolean not null default false,
  thanks     text not null default '' check (char_length(thanks) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (coach_id, code)
);
alter table public.coach_page_magnets enable row level security;
create policy "a coach keeps their own magnets" on public.coach_page_magnets
  for all to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()) and (path is null or (storage.foldername(path))[1] = coach_id::text));

create table public.coach_page_forms (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null references auth.users on delete cascade,
  code       text not null check (public.coach_page_code_ok(code)),
  title      text not null check (char_length(btrim(title)) between 1 and 80),
  line       text not null default '' check (char_length(line) <= 200),
  qs         jsonb not null default '[]'::jsonb,
  thanks     text not null default '' check (char_length(thanks) <= 200),
  closes     date,
  cap        integer check (cap is null or cap between 1 and 10000),
  live       boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (coach_id, code)
);
alter table public.coach_page_forms enable row level security;
create policy "a coach keeps their own forms" on public.coach_page_forms
  for all to authenticated using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

-- A question: {q (120), k 'text' | 'one' | 'yn', opts [2 to 6, 40 each] for 'one'}. Up to five.
create function public.coach_page_qs_ok(p jsonb) returns boolean
  language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 5 and not exists (
    select 1 from jsonb_array_elements(p) x
     where jsonb_typeof(x) <> 'object'
        or char_length(btrim(coalesce(x ->> 'q', ''))) not between 1 and 120
        or coalesce(x ->> 'k', '') not in ('text', 'one', 'yn')
        or (x ->> 'k' = 'one' and (jsonb_typeof(x -> 'opts') <> 'array'
              or jsonb_array_length(x -> 'opts') not between 2 and 6
              or exists (select 1 from jsonb_array_elements(x -> 'opts') o
                          where jsonb_typeof(o) <> 'string' or char_length(btrim(o #>> '{}')) not between 1 and 40))));
$$;
alter table public.coach_page_forms add constraint coach_page_forms_qs_ok check (public.coach_page_qs_ok(qs));

-- a code is one place: not both a magnet and a form; ten of each a coach
create function public.coach_page_items_check() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_table_name = 'coach_page_magnets' then
    if exists (select 1 from public.coach_page_forms f where f.coach_id = new.coach_id and f.code = new.code) then
      raise exception 'code_taken';
    end if;
    if tg_op = 'INSERT' and (select count(*) from public.coach_page_magnets m where m.coach_id = new.coach_id) >= 10 then
      raise exception 'too_many';
    end if;
    if new.live and new.path is null then raise exception 'no_file'; end if;
  else
    if exists (select 1 from public.coach_page_magnets m where m.coach_id = new.coach_id and m.code = new.code) then
      raise exception 'code_taken';
    end if;
    if tg_op = 'INSERT' and (select count(*) from public.coach_page_forms f where f.coach_id = new.coach_id) >= 10 then
      raise exception 'too_many';
    end if;
  end if;
  return new;
end;
$$;
create trigger coach_page_magnets_check before insert or update on public.coach_page_magnets
  for each row execute function public.coach_page_items_check();
create trigger coach_page_forms_check before insert or update on public.coach_page_forms
  for each row execute function public.coach_page_items_check();

-- Counts: sends and downloads by magnet or form and day. Nothing about who.
create table public.coach_page_item_figs (
  coach_id uuid not null references auth.users on delete cascade,
  item     uuid not null,
  day      date not null,
  sent     integer not null default 0,
  dl       integer not null default 0,
  primary key (item, day)
);
alter table public.coach_page_item_figs enable row level security;
create policy "a coach reads their own item figures" on public.coach_page_item_figs
  for select to authenticated using (coach_id = (select auth.uid()));
revoke insert, update, delete on public.coach_page_item_figs from anon, authenticated;

-- A form's sends in all, for its cap. Kept apart from the counts so the cap holds however the days fall.
create function public.coach_page_form_sent(p_form uuid) returns integer
  language sql stable security definer set search_path = ''
as $$ select coalesce(sum(f.sent), 0)::integer from public.coach_page_item_figs f where f.item = p_form; $$;
revoke all on function public.coach_page_form_sent(uuid) from public, anon, authenticated;

create function public.coach_page_items_mine() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'magnets', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'code', m.code, 'title', m.title, 'line', m.line, 'path', m.path, 'file_name', m.file_name,
        'live', m.live, 'thanks', m.thanks,
        'sent', (select coalesce(sum(f.sent), 0) from public.coach_page_item_figs f where f.item = m.id),
        'dl', (select coalesce(sum(f.dl), 0) from public.coach_page_item_figs f where f.item = m.id))
        order by m.created_at) from public.coach_page_magnets m where m.coach_id = (select auth.uid())), '[]'::jsonb),
    'forms', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'code', f.code, 'title', f.title, 'line', f.line, 'qs', f.qs, 'thanks', f.thanks,
        'closes', f.closes, 'cap', f.cap, 'live', f.live, 'sent', public.coach_page_form_sent(f.id))
        order by f.created_at) from public.coach_page_forms f where f.coach_id = (select auth.uid())), '[]'::jsonb));
$$;
revoke all on function public.coach_page_items_mine() from public, anon;
grant execute on function public.coach_page_items_mine() to authenticated;

-- ---------- what anyone may read ----------
-- The page as before, with offers, FAQs, the results its clients said yes to, a team's listed coaches, and the
-- live magnets and forms (title and code only).
create or replace function public.coach_page_web(p_slug text, p_key text default null) returns jsonb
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
    'updated', coalesce(p.updated_at, p.published_at), 'preview', prev,
    'plans', p.plans,
    'faqs', (select coalesce(jsonb_agg(f), '[]'::jsonb) from jsonb_array_elements(p.faqs) f
              where char_length(btrim(coalesce(f ->> 'a', ''))) > 0),
    'results', (select coalesce(jsonb_agg(jsonb_build_object('words', r.words, 'who', r.who, 'fig', r.fig)
                                          order by r.pos, r.asked_at), '[]'::jsonb)
                  from public.coach_page_results r
                  join public.coach_links l on l.id = r.link_id and l.status in ('active', 'paused')
                 where r.coach_id = p.coach_id and r.state = 'yes'),
    'team', public.coach_page_team(p.coach_id),
    'magnets', (select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'title', g.title, 'line', g.line)
                                          order by g.created_at), '[]'::jsonb)
                  from public.coach_page_magnets g where g.coach_id = p.coach_id and (g.live or prev) and g.path is not null),
    'forms', (select coalesce(jsonb_agg(jsonb_build_object('code', f.code, 'title', f.title) order by f.created_at), '[]'::jsonb)
                from public.coach_page_forms f where f.coach_id = p.coach_id and (f.live or prev)));
end;
$$;
revoke all on function public.coach_page_web(text, text) from public;
grant execute on function public.coach_page_web(text, text) to anon, authenticated;

-- One magnet or form as a visitor sees it, under a page anyone may see (or the coach's preview).
-- Answers {kind 'magnet' | 'form', page {slug, name, brand, photo, open}, code, title, line, qs, full, closed}.
create function public.coach_page_item(p_slug text, p_code text, p_key text default null) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  pg jsonb := public.coach_page_web(p_slug, p_key);
  cid uuid;
  prev boolean;
  g public.coach_page_magnets;
  f public.coach_page_forms;
  c text := lower(btrim(coalesce(p_code, '')));
  head jsonb;
begin
  if pg is null or pg ? 'moved' then return null; end if;
  prev := coalesce((pg ->> 'preview')::boolean, false);
  select x.coach_id into cid from public.coach_pages x where x.slug = pg ->> 'slug';
  head := jsonb_build_object('slug', pg -> 'slug', 'name', pg -> 'name', 'brand', pg -> 'brand', 'photo', pg -> 'photo',
                             'open', pg -> 'open', 'preview', prev);
  select * into g from public.coach_page_magnets x where x.coach_id = cid and x.code = c and (x.live or prev) and x.path is not null;
  if g.id is not null then
    return jsonb_build_object('kind', 'magnet', 'page', head, 'code', g.code, 'title', g.title, 'line', g.line,
                              'thanks', g.thanks);
  end if;
  select * into f from public.coach_page_forms x where x.coach_id = cid and x.code = c and (x.live or prev);
  if f.id is not null then
    return jsonb_build_object('kind', 'form', 'page', head, 'code', f.code, 'title', f.title, 'line', f.line,
                              'qs', f.qs, 'thanks', f.thanks,
                              'closed', f.closes is not null and f.closes < (now() at time zone 'Europe/Dublin')::date,
                              'full', f.cap is not null and public.coach_page_form_sent(f.id) >= f.cap);
  end if;
  return null;
end;
$$;
revoke all on function public.coach_page_item(text, text, text) from public;
grant execute on function public.coach_page_item(text, text, text) to anon, authenticated;

-- ---------- a send from a magnet's or a form's page ----------
create function public.coach_page_take_v() returns text
  language sql immutable set search_path = ''
as $$ select 'download-1'::text; $$;

create table public.coach_page_dl_keys (
  key_hash  text primary key,
  magnet_id uuid not null references public.coach_page_magnets on delete cascade,
  until     timestamptz not null,
  uses      integer not null default 0
);
alter table public.coach_page_dl_keys enable row level security;
revoke all on public.coach_page_dl_keys from anon, authenticated;

-- Called only by the `page` server function. p as coach_page_enquire's (first, last, email, phone, s, utm, news,
-- tz) with answers [{q, a}] for a form. Answers {ok, first, thanks, kind, key (a magnet's download key, shown
-- once)} or raises as coach_page_enquire does, and also closed (a form past its date or full), no_answer.
create function public.coach_page_take(p_slug text, p_code text, p jsonb, p_net text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  pg public.coach_pages;
  g public.coach_page_magnets;
  f public.coach_page_forms;
  lk public.coach_page_links;
  c text := lower(btrim(coalesce(p_code, '')));
  first_ text := left(btrim(coalesce(p ->> 'first', '')), 40);
  last_ text := left(btrim(coalesce(p ->> 'last', '')), 40);
  email_ text := lower(btrim(coalesce(p ->> 'email', '')));
  lcode text := lower(btrim(coalesce(p ->> 's', '')));
  src text;
  tag text;
  it_id uuid;
  kind text;
  v text;
  lead uuid;
  ans jsonb := '[]'::jsonb;
  q jsonb;
  a text;
  i integer := 0;
  key text;
  thanks text;
  has_kind boolean := false;
begin
  if not public.coach_pages_public() then raise exception 'not_found'; end if;
  select * into pg from public.coach_pages x where x.slug = lower(btrim(coalesce(p_slug, ''))) and x.state = 'published';
  if pg.coach_id is null then raise exception 'not_found'; end if;
  select * into g from public.coach_page_magnets x where x.coach_id = pg.coach_id and x.code = c and x.live and x.path is not null;
  if g.id is null then
    select * into f from public.coach_page_forms x where x.coach_id = pg.coach_id and x.code = c and x.live;
    if f.id is null then raise exception 'not_found'; end if;
    if (f.closes is not null and f.closes < (now() at time zone 'Europe/Dublin')::date)
       or (f.cap is not null and public.coach_page_form_sent(f.id) >= f.cap) then
      raise exception 'closed';
    end if;
    it_id := f.id; kind := 'form'; v := public.coach_page_form_v(); src := 'page'; thanks := f.thanks;
  else
    it_id := g.id; kind := 'magnet'; v := public.coach_page_take_v(); src := 'download'; thanks := g.thanks;
  end if;
  tag := c;

  if first_ = '' then raise exception 'no_name'; end if;
  if first_ ~* '(https?:|www\.|://|<|>|@)' or last_ ~* '(https?:|www\.|://|<|>|@)' then raise exception 'bad_name'; end if;
  if email_ !~ '^[^@\s<>",;:()\\]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
     or char_length(email_) > 120 then
    raise exception 'no_email';
  end if;

  -- a form's answers, in its own order, checked against its own questions
  if kind = 'form' then
    for q in select x from jsonb_array_elements(f.qs) x loop
      a := left(btrim(coalesce(p -> 'answers' ->> i, '')), 400);
      if q ->> 'k' = 'yn' and a not in ('', 'Yes', 'No') then a := ''; end if;
      if q ->> 'k' = 'one' and a <> '' and not (q -> 'opts' ? a) then a := ''; end if;
      if a <> '' then ans := ans || jsonb_build_array(jsonb_build_object('q', q ->> 'q', 'a', a)); end if;
      i := i + 1;
    end loop;
  end if;

  if coalesce(p_net, '') <> '' and not public.coach_page_limit('n:' || left(p_net, 64), interval '1 hour', 5) then
    raise exception 'too_many';
  end if;
  if not public.coach_page_limit('p:' || pg.coach_id::text, interval '1 day', 60) then raise exception 'too_many'; end if;

  -- where they came from: the link that brought them to the page, where it is one of the coach's; the magnet's or
  -- form's own code otherwise
  if lcode <> '' then
    select * into lk from public.coach_page_links l where l.coach_id = pg.coach_id and l.code = lcode and not l.gone;
  end if;
  if lk.id is not null then src := lk.ch; tag := lk.code; end if;

  if to_regprocedure('public.sales_lead_inbound(uuid, jsonb)') is null then raise exception 'sales_off'; end if;
  execute 'select public.sales_lead_inbound($1, $2)' into lead using pg.coach_id, jsonb_strip_nulls(jsonb_build_object(
    'first', first_, 'last', last_, 'email', email_,
    'phone', nullif(left(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+() -]', '', 'g'), 24), ''),
    'src', src, 'tag', tag, 'v', v, 'form', c,
    'answers', case when jsonb_array_length(ans) > 0 then ans end,
    'tz', left(coalesce(p ->> 'tz', ''), 40),
    'consent', jsonb_build_object('reply', true, 'news', coalesce((p ->> 'news')::boolean, false), 'v', v,
                                  'page', pg.slug, 'item', c, 'at', now())));

  if to_regprocedure('public.email_consent_put(uuid, text, text, text, text, jsonb, boolean)') is not null then
    execute 'select public.email_consent_put($1, $2, ''reply'', ''form'', $3, $4, true)'
      using pg.coach_id, email_, v, jsonb_build_object('page', pg.slug, 'item', c, 'link', lcode, 'lead', lead);
    if coalesce((p ->> 'news')::boolean, false) then
      execute 'select public.email_consent_put($1, $2, ''marketing'', ''form'', $3, $4, true)'
        using pg.coach_id, email_, v, jsonb_build_object('page', pg.slug, 'item', c, 'link', lcode, 'lead', lead);
    end if;
  end if;

  insert into public.coach_page_item_figs (coach_id, item, day, sent)
    values (pg.coach_id, it_id, (now() at time zone 'Europe/Dublin')::date, 1)
    on conflict (item, day) do update set sent = public.coach_page_item_figs.sent + 1;

  if kind = 'magnet' then
    key := encode(extensions.gen_random_bytes(18), 'hex');
    delete from public.coach_page_dl_keys k where k.until < now();
    insert into public.coach_page_dl_keys (key_hash, magnet_id, until)
      values (encode(extensions.digest(key, 'sha256'), 'hex'), g.id, now() + interval '7 days');
    -- the download by email too, once the email area has the kind (an account email: it is the thing asked for)
    if to_regprocedure('public.email_add(uuid, text, text, jsonb, jsonb, timestamptz)') is not null
       and to_regprocedure('public.email_kinds()') is not null then
      execute 'select exists (select 1 from public.email_kinds() k where k.kind = ''magnet'')' into has_kind;
    end if;
    if has_kind then
      begin
        execute 'select public.email_add($1, ''magnet'', $2, $3, $4)'
          using pg.coach_id, email_,
                jsonb_build_object('first', first_, 'coach', pg.name, 'title', g.title,
                                   'link', 'https://embertrain.com/_d/' || key),
                jsonb_build_object('lead', lead, 'magnet', g.id);
      exception when others then
        raise warning 'coach_page_take: email %', sqlerrm;
      end;
    end if;
  end if;

  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'first', first_, 'thanks', thanks, 'kind', kind,
                                              'key', key, 'name', pg.name, 'slug', pg.slug));
end;
$$;
revoke all on function public.coach_page_take(text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.coach_page_take(text, text, jsonb, text) to service_role;

-- A download: the key gives the file's place in the bucket for the server function to make a six-hour link,
-- while it lasts and while the magnet is live. Each use is counted.
create function public.coach_page_download(p_key text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  k public.coach_page_dl_keys;
  g public.coach_page_magnets;
begin
  if coalesce(p_key, '') !~ '^[0-9a-f]{36}$' then return null; end if;
  select * into k from public.coach_page_dl_keys x
   where x.key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex') and x.until > now();
  if k.magnet_id is null then return null; end if;
  select * into g from public.coach_page_magnets x where x.id = k.magnet_id and x.live and x.path is not null;
  if g.id is null or not public.coach_pages_public() then return null; end if;
  update public.coach_page_dl_keys x set uses = x.uses + 1 where x.key_hash = k.key_hash;
  insert into public.coach_page_item_figs (coach_id, item, day, dl)
    values (g.coach_id, g.id, (now() at time zone 'Europe/Dublin')::date, 1)
    on conflict (item, day) do update set dl = public.coach_page_item_figs.dl + 1;
  return jsonb_build_object('path', g.path, 'name', coalesce(nullif(g.file_name, ''), g.code || '.pdf'));
end;
$$;
revoke all on function public.coach_page_download(text) from public, anon, authenticated;
grant execute on function public.coach_page_download(text) to service_role;

-- The download by email is an account-stream kind of the email area's list (its migration 20270112100000).
-- Added only where that list is in place; nothing here ever replaces email_kinds().
do $$
begin
  if to_regclass('public.email_kind_list') is not null then
    execute 'insert into public.email_kind_list (kind, stream) values (''magnet'', ''account'') on conflict (kind) do nothing';
  end if;
end;
$$;


-- ---------- a team's page: "Which coach?" on the enquiry form ----------
-- The enquiry form of build thread 3, unchanged but for one optional answer: on a team owner's page the visitor
-- may say which of the listed coaches they would like. The lead stays the owner's; the name is an answer on it.
create or replace function public.coach_page_enquire(p_slug text, p jsonb, p_net text) returns jsonb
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
  which_ text := left(btrim(coalesce(p ->> 'which', '')), 40);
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
  -- a team's page: "Which coach?" counts only as one of the coaches the page lists, and is kept as an answer
  if which_ <> '' and not exists (select 1 from jsonb_array_elements(public.coach_page_team(pg.coach_id)) t
                                   where t ->> 'name' = which_) then
    which_ := '';
  end if;

  if to_regprocedure('public.sales_lead_inbound(uuid, jsonb)') is null then raise exception 'sales_off'; end if;
  execute 'select public.sales_lead_inbound($1, $2)' into lead using pg.coach_id, jsonb_strip_nulls(jsonb_build_object(
    'first', first_, 'last', last_, 'email', email_,
    'phone', left(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+() -]', '', 'g'), 24),
    'note', left(btrim(coalesce(p ->> 'note', '')), 800),
    'src', src, 'tag', tag, 'heard', heard, 'by', left(btrim(coalesce(p ->> 'by', '')), 40),
    'utm', case when utm = '{}'::jsonb then null else utm end, 'v', v,
    'tz', left(coalesce(p ->> 'tz', ''), 40),
    'answers', case when which_ <> '' then jsonb_build_array(jsonb_build_object('q', 'Which coach?', 'a', which_)) end,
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
