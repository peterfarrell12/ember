-- Marketing, made simpler (owner's approval, 22 December 2026, "Build it as shown"): a coach's posts go out by
-- themselves at the time they chose, or their phone tells them it is time. The app's half is promos.js and
-- 08vz-mktnew.js; Instagram's half is supabase/functions/instagram.
--
-- The rules:
--   - Posting by itself is off for everyone until the owner says: ember_settings social_posts is 'off', 'testers' or
--     'on' and starts on 'testers' (the same people as ig_testers). It also needs the Meta app's secrets, a connected
--     Instagram, and Instagram's own yes to posting for that account (ig_links.posts).
--   - Where any of that is missing, and always for a story, nothing is posted: at that time the coach gets one
--     notification saying a post is ready, which never says a word of it.
--   - A post is claimed before it is sent, so nothing goes out twice; one that may have gone is never tried again by
--     itself. A post more than six hours late is not sent: it says so instead.
--   - Nobody reads coach_posts through the API: everything is a coach_post_* function, and only for its own coach.

insert into public.ember_settings (key, value) values ('social_posts', '"testers"'::jsonb) on conflict (key) do nothing;
insert into public.push_kind_list (k, who) values ('post', 'coach') on conflict do nothing;

alter table public.ig_links add column posts boolean not null default false;

create table public.coach_posts (
  coach_id   uuid not null references auth.users on delete cascade,
  piece      text not null check (piece ~ '^[A-Za-z0-9_-]{1,24}$'),
  k          text not null check (k in ('post', 'story')),
  places     text[] not null default '{}' check (places <@ array['ig', 'fb']),
  words      text not null check (char_length(words) between 1 and 2200),
  pic        text not null default '' check (char_length(pic) <= 120),
  at         timestamptz not null,
  state      text not null default 'queued' check (state in ('queued', 'sending', 'posted', 'told', 'failed')),
  why        text not null default '' check (char_length(why) <= 40),
  claimed_at timestamptz,
  done_at    timestamptz,
  updated_at timestamptz not null default now(),
  primary key (coach_id, piece)
);
create index coach_posts_due on public.coach_posts (at) where state in ('queued', 'sending');
alter table public.coach_posts enable row level security;
revoke all on public.coach_posts from anon, authenticated;

/* May this coach's posts go out by themselves: the owner's switch, then their own connection. */
create function public.coach_post_offered(p_user uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select public.ig_offered(p_user) and
    case coalesce((select e.value #>> '{}' from public.ember_settings e where e.key = 'social_posts'), 'off')
      when 'on' then true
      when 'testers' then exists (select 1 from public.ig_testers t where t.user_id = p_user)
      else false end;
$$;
create function public.coach_post_auto(p_user uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select public.coach_post_offered(p_user)
     and exists (select 1 from public.ig_links l where l.ws = p_user and l.posts and l.expires_at > now());
$$;

/* What the coach's app draws from: whether it is offered, where posts go by themselves, and how each one stands. */
create function public.coach_posts_mine() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'offered', public.coach_post_offered((select auth.uid())),
    'connected', exists (select 1 from public.ig_links l where l.ws = (select auth.uid())),
    'live', case when public.coach_post_auto((select auth.uid())) then '["ig"]'::jsonb else '[]'::jsonb end,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', p.piece, 'state', p.state, 'at', p.at, 'why', p.why)
                          || case when p.state = 'queued' then jsonb_build_object('words', p.words) else '{}'::jsonb end)
                        from public.coach_posts p
                       where p.coach_id = (select auth.uid()) and p.at > now() - interval '120 days'), '[]'::jsonb));
$$;

/* A post put on the clock, or changed. One already out, or on its way, is left as it is. */
create function public.coach_post_put(p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  at_ timestamptz;
  pic_ text := coalesce(p ->> 'pic', '');
  words_ text := left(btrim(coalesce(p ->> 'words', '')), 2200);
  to_ text[] := array(select x from jsonb_array_elements_text(
                 case when jsonb_typeof(p -> 'to') = 'array' then p -> 'to' else '[]'::jsonb end) x where x in ('ig', 'fb'));
  was text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if coalesce(p ->> 'id', '') !~ '^[A-Za-z0-9_-]{1,24}$' or coalesce(p ->> 'k', '') not in ('post', 'story') then
    raise exception 'bad_post';
  end if;
  if words_ = '' then return jsonb_build_object('no', 'empty'); end if;
  begin
    at_ := (p ->> 'at')::timestamptz;
  exception when others then
    raise exception 'bad_post';
  end;
  if at_ is null or at_ < now() - interval '1 minute' then return jsonb_build_object('no', 'past'); end if;
  if at_ > now() + interval '200 days' then return jsonb_build_object('no', 'far'); end if;
  -- a picture is the coach's own, from their own folder
  if pic_ <> '' and (split_part(pic_, '/', 1) <> me::text or pic_ !~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]{4,60}$') then
    raise exception 'bad_post';
  end if;
  select c.state into was from public.coach_posts c where c.coach_id = me and c.piece = p ->> 'id' for update;
  if was in ('sending', 'posted') then return jsonb_build_object('no', was); end if;
  if was is null and (select count(*) from public.coach_posts c where c.coach_id = me and c.state = 'queued') >= 100 then
    return jsonb_build_object('no', 'too_many');
  end if;
  insert into public.coach_posts (coach_id, piece, k, places, words, pic, at)
    values (me, p ->> 'id', p ->> 'k', to_, words_, pic_, at_)
    on conflict (coach_id, piece) do update
      set k = excluded.k, places = excluded.places, words = excluded.words, pic = excluded.pic, at = excluded.at,
          state = 'queued', why = '', claimed_at = null, done_at = null, updated_at = now();
  return jsonb_build_object('ok', true,
    'auto', p ->> 'k' = 'post' and 'ig' = any (to_) and pic_ <> '' and public.coach_post_auto(me));
end;
$$;

/* Taken off the clock. False when it is already out or on its way. */
create function public.coach_post_drop(p_piece text) returns boolean
  language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.coach_posts c
   where c.coach_id = (select auth.uid()) and c.piece = p_piece and c.state not in ('sending', 'posted');
  return not exists (select 1 from public.coach_posts c
                      where c.coach_id = (select auth.uid()) and c.piece = p_piece);
end;
$$;

/* ---------- the server's own ---------- */

/* Instagram's yes to posting, as the coach gave it when connecting. */
create function public.ig_posts_allowed(p_ws uuid, p_on boolean) returns void
  language sql security definer set search_path = ''
as $$
  update public.ig_links set posts = coalesce(p_on, false) where ws = p_ws;
$$;

/* What is due to be posted by itself, claimed in the same step so nothing goes twice. */
create function public.coach_post_claim(p_n integer default 10) returns jsonb
  language sql security definer set search_path = ''
as $$
  with due as (
    select c.coach_id, c.piece from public.coach_posts c
     where c.state = 'queued' and c.at <= now() and c.at > now() - interval '6 hours'
       and c.k = 'post' and 'ig' = any (c.places) and c.pic <> '' and public.coach_post_auto(c.coach_id)
     order by c.at limit greatest(1, least(p_n, 20)) for update of c skip locked),
  took as (
    update public.coach_posts c set state = 'sending', claimed_at = now(), updated_at = now()
      from due where c.coach_id = due.coach_id and c.piece = due.piece
    returning c.*)
  select coalesce(jsonb_agg(jsonb_build_object('ws', t.coach_id, 'piece', t.piece, 'words', t.words, 'pic', t.pic,
           'ig_id', l.ig_id, 'username', l.username, 'token', l.token, 'expires_at', l.expires_at)), '[]'::jsonb)
    from took t join public.ig_links l on l.ws = t.coach_id;
$$;

/* How it went. One that failed tells the coach once, with no word of the post. */
create function public.coach_post_done(p_ws uuid, p_piece text, p_ok boolean, p_why text default '') returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  update public.coach_posts
     set state = case when p_ok then 'posted' else 'failed' end, why = left(coalesce(p_why, ''), 40),
         done_at = now(), updated_at = now()
   where coach_id = p_ws and piece = p_piece and state = 'sending';
  if found and not p_ok then
    perform public.push_add(p_ws, 'post', 'post:fail:' || p_piece || ':' || to_char(now(), 'YYYYMMDDHH24MI'),
      'Marketing', 'A post did not go out', 'post:' || p_piece, 'post:' || p_piece);
  end if;
end;
$$;

create function public.coach_post_kick() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  s text;
  u text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then return; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into s using 'ember_cron_secret';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into u using 'ember_functions_url';
  if s is null or u is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 60000)'
    using rtrim(u, '/') || '/instagram',
          jsonb_build_object('Content-Type', 'application/json', 'x-ember-cron', s),
          '{"do": "posts"}'::jsonb;
exception when others then
  raise warning 'coach_post_kick: %', sqlerrm;
end;
$$;

/* Every minute: tell the coach about what they post themselves, and ask the function to send the rest. */
create function public.coach_post_tick() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  c record;
begin
  -- one that was claimed and never answered for may have gone out: it is not tried again
  for c in select x.coach_id, x.piece from public.coach_posts x
            where x.state = 'sending' and x.claimed_at < now() - interval '15 minutes' limit 50 loop
    perform public.coach_post_done(c.coach_id, c.piece, false, 'unsure');
  end loop;
  for c in select * from public.coach_posts x where x.state = 'queued' and x.at <= now()
            and (x.at <= now() - interval '6 hours' or x.k = 'story' or not ('ig' = any (x.places)) or x.pic = ''
                 or not public.coach_post_auto(x.coach_id))
            order by x.at limit 200 for update skip locked loop
    if c.at <= now() - interval '6 hours' then
      update public.coach_posts set state = 'failed', why = 'late', done_at = now(), updated_at = now()
       where coach_id = c.coach_id and piece = c.piece;
      perform public.push_add(c.coach_id, 'post', 'post:late:' || c.piece || ':' || to_char(c.at, 'YYYYMMDDHH24MI'),
        'Marketing', 'A post did not go out', 'post:' || c.piece, 'post:' || c.piece);
    else
      update public.coach_posts set state = 'told', done_at = now(), updated_at = now()
       where coach_id = c.coach_id and piece = c.piece;
      perform public.push_add(c.coach_id, 'post', 'post:' || c.piece || ':' || to_char(c.at, 'YYYYMMDDHH24MI'),
        'Marketing', case when c.k = 'story' then 'A story is ready for you to post' else 'A post is ready for you to post' end,
        'post:' || c.piece, 'post:' || c.piece);
    end if;
  end loop;
  if exists (select 1 from public.coach_posts x where x.state = 'queued' and x.at <= now()) then
    perform public.coach_post_kick();
  end if;
end;
$$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-posts', '* * * * *', 'select public.coach_post_tick()');
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['coach_posts_mine()', 'coach_post_put(jsonb)', 'coach_post_drop(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['coach_post_offered(uuid)', 'coach_post_auto(uuid)', 'coach_post_kick()', 'coach_post_tick()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['coach_post_offered(uuid)', 'ig_posts_allowed(uuid, boolean)', 'coach_post_claim(integer)',
                           'coach_post_done(uuid, text, boolean, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;

/* A block of the page can be put away without losing what it says: hidden here, kept in its own column. The keys are
   the page's own section keys; what a visitor is given leaves them out (coach_page_web, below). */
alter table public.coach_pages add column hid text[] not null default '{}'
  check (cardinality(hid) <= 20);

create or replace function public.coach_page_web(p_slug text, p_key text default null) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  s text := lower(btrim(coalesce(p_slug, '')));
  p public.coach_pages;
  prev boolean := false;
  m public.coach_page_moves;
  j jsonb;
  h text;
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
  j := jsonb_build_object(
    'slug', p.slug, 'name', p.name, 'headline', p.headline, 'sub', p.sub, 'about', p.about, 'who', p.who,
    'offers', p.offers, 'how', p.how, 'ord', to_jsonb(p.ord), 'book', p.book, 'brand', p.brand,
    'photo', p.photo, 'cover', p.cover, 'seo_title', p.seo_title, 'seo_desc', p.seo_desc,
    'listed', p.listed, 'open', p.open, 'thanks', p.thanks, 'state', p.state,
    'updated', coalesce(p.updated_at, p.published_at), 'preview', prev,
    'plans', p.plans,
    'look', p.look, 'peek', p.peek,
    'booking', public.mkt_page_booking(p.coach_id),
    'times', public.mkt_page_times(p.coach_id),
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
  -- what the coach put away is not given to a visitor, nor shown in their own preview
  foreach h in array p.hid loop
    if h in ('about', 'who', 'offers', 'how') then j := j || jsonb_build_object(h, '');
    elsif h in ('plans', 'faqs', 'results', 'team', 'magnets', 'forms') then j := j || jsonb_build_object(h, '[]'::jsonb);
    elsif h = 'booking' then j := j || '{"booking": false, "times": null, "book": ""}'::jsonb;
    end if;
  end loop;
  return j;
end;
$$;
