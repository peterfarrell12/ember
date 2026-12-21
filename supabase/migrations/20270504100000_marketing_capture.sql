-- Marketing rethink, round 3 (21 December 2026; owner's approval, 17 December 2026, "Build as written, three
-- rounds", of the Marketing rethink plan https://claude.ai/artifact/LebR4RnFTfK2BJyNeNRCT3): two more ways in,
-- both landing in Sales as someone new through sales_lead_inbound, as every way in does.
--
-- 1. A quiz is one of the coach's forms on their own (coach_page_forms) with a `quiz`: two to four results,
--    each a title and a few words, and each choice of a one-of question pointing at one result (`r` on the
--    question, one number a choice). The result is the one most chosen, counted here by rules, and shown on the
--    thank-you page; the answers go to Sales as any form's do. Nothing about health is asked (the app's check).
-- 2. Other apps (Zapier, Make, a form builder of the coach's own) send a lead to an address of the coach's:
--    embertrain.com/_in/<key>, which the site's Worker hands to the `page` function with the key only it holds.
--    The key is 36 random characters, shown once; only its hash is kept. Sixty a hook an hour. Name and email,
--    and a phone, an Instagram name and up to five answers; an answer whose question reads as about health is
--    dropped, never kept. The per-network limit is per address too, since Zapier and Make send from shared pools. Like everything public, nothing is taken until pages_public and PAGE_KEY are on.

/* ---------- 1. a quiz ---------- */
alter table public.coach_page_forms add column quiz jsonb;

-- {results: [{t (1 to 60), x (0 to 400)}] two to four}, and each 'one' question's `r`, when it has one, a
-- whole number a choice, each a result's place
create function public.coach_page_quiz_ok(p_qs jsonb, p_quiz jsonb) returns boolean
  language sql immutable set search_path = ''
as $$
  select p_quiz is null or (
    jsonb_typeof(p_quiz) = 'object'
    and jsonb_typeof(p_quiz -> 'results') = 'array'
    and jsonb_array_length(p_quiz -> 'results') between 2 and 4
    and not exists (
      select 1 from jsonb_array_elements(p_quiz -> 'results') x
       where jsonb_typeof(x) <> 'object'
          or char_length(btrim(coalesce(x ->> 't', ''))) not between 1 and 60
          or char_length(coalesce(x ->> 'x', '')) > 400)
    and not exists (
      select 1 from jsonb_array_elements(p_qs) q
       where q ? 'r' and (
             q ->> 'k' <> 'one'
          or jsonb_typeof(q -> 'r') <> 'array'
          or jsonb_array_length(q -> 'r') <> jsonb_array_length(q -> 'opts')
          or exists (select 1 from jsonb_array_elements(q -> 'r') r
                      where jsonb_typeof(r) <> 'number'
                         or (r #>> '{}')::numeric not in (0, 1, 2, 3)
                         or (r #>> '{}')::int >= jsonb_array_length(p_quiz -> 'results'))))
    -- a quiz with no question that points anywhere has no result to give
    and exists (select 1 from jsonb_array_elements(p_qs) q where q ? 'r'));
$$;
alter table public.coach_page_forms add constraint coach_page_forms_quiz_ok check (public.coach_page_quiz_ok(qs, quiz));

-- The result for a send's answers, in the order of the form's questions: the result most chosen, the first
-- of those tied. Null for a form with no quiz or answers that point nowhere. Server only.
create function public.coach_page_quiz_result(p_slug text, p_code text, p_answers jsonb) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  f public.coach_page_forms;
  q jsonb;
  i integer := 0;
  a text;
  at integer;
  tally integer[] := array[0, 0, 0, 0];
  best integer := -1;
  bestn integer := 0;
  k integer;
begin
  select x.* into f from public.coach_page_forms x
    join public.coach_pages pg on pg.coach_id = x.coach_id
   where pg.slug = lower(btrim(coalesce(p_slug, ''))) and x.code = lower(btrim(coalesce(p_code, ''))) and x.live;
  if f.id is null or f.quiz is null then return null; end if;
  for q in select x from jsonb_array_elements(f.qs) x loop
    a := btrim(coalesce(p_answers ->> i, ''));
    if q ? 'r' and a <> '' then
      select o.n - 1 into at from jsonb_array_elements_text(q -> 'opts') with ordinality o(v, n) where o.v = a;
      if at is not null then
        k := (q -> 'r' ->> at)::int;
        tally[k + 1] := tally[k + 1] + 1;
      end if;
    end if;
    i := i + 1;
  end loop;
  for k in 0 .. jsonb_array_length(f.quiz -> 'results') - 1 loop
    if tally[k + 1] > bestn then best := k; bestn := tally[k + 1]; end if;
  end loop;
  if best < 0 then return null; end if;
  return jsonb_build_object('t', f.quiz -> 'results' -> best ->> 't', 'x', coalesce(f.quiz -> 'results' -> best ->> 'x', ''));
end;
$$;
revoke all on function public.coach_page_quiz_result(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.coach_page_quiz_result(text, text, jsonb) to service_role;

-- the coach's own list now carries each form's quiz
create or replace function public.coach_page_items_mine() returns jsonb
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
        'closes', f.closes, 'cap', f.cap, 'live', f.live, 'sent', public.coach_page_form_sent(f.id),
        'quiz', f.quiz)
        order by f.created_at) from public.coach_page_forms f where f.coach_id = (select auth.uid())), '[]'::jsonb));
$$;
revoke all on function public.coach_page_items_mine() from public, anon;
grant execute on function public.coach_page_items_mine() to authenticated;

/* ---------- 2. an address for other apps ---------- */
create table public.coach_hooks (
  id        uuid primary key default gen_random_uuid(),
  coach_id  uuid not null references auth.users on delete cascade,
  label     text not null check (char_length(btrim(label)) between 1 and 40),
  key_hash  text not null unique,
  made_at   timestamptz not null default now(),
  last_at   timestamptz,
  n         integer not null default 0
);
alter table public.coach_hooks enable row level security;
revoke all on public.coach_hooks from anon, authenticated;

-- A new address: the key is answered once and never again. Five a coach.
create function public.mkt_hook_make(p_label text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  key text := encode(extensions.gen_random_bytes(18), 'hex');
  lb text := left(btrim(coalesce(p_label, '')), 40);
  h public.coach_hooks;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if lb = '' then raise exception 'no_label'; end if;
  perform pg_advisory_xact_lock(hashtextextended('hooks:' || me::text, 0));
  if (select count(*) from public.coach_hooks x where x.coach_id = me) >= 5 then raise exception 'too_many'; end if;
  insert into public.coach_hooks (coach_id, label, key_hash)
    values (me, lb, encode(extensions.digest(key, 'sha256'), 'hex')) returning * into h;
  return jsonb_build_object('id', h.id, 'label', h.label, 'key', key, 'made_at', h.made_at);
end;
$$;

-- The coach's addresses: the label, when made, when last used and how many came, never the key or its hash
create function public.mkt_hooks() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'label', h.label, 'made_at', h.made_at,
                                               'last_at', h.last_at, 'n', h.n) order by h.made_at), '[]'::jsonb)
    from public.coach_hooks h where h.coach_id = (select auth.uid());
$$;

create function public.mkt_hook_drop(p_id uuid) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.coach_hooks h where h.id = p_id and h.coach_id = (select auth.uid());
$$;

-- a question that reads as about health: its answer is dropped, never kept
create function public.coach_hook_health(p_q text) returns boolean
  language sql immutable set search_path = ''
as $$
  select coalesce(p_q, '') ~* '(health|medical|medic|meds\M|injur|condition|illness|disease|diagnos|pregnan|surgery|operation|diabet|blood|heart|asthma|allerg|disabil|mental|anxiety|depress|eating disorder|period|cycle|menopaus|weight|bmi|pain|knee|back problem|joint|physio|\mgp\M|doctor|symptom|par-?q|prescri)';
$$;

-- Called only by the `page` server function, for embertrain.com/_in/<key>. p: first, last, email, phone, ig,
-- answers [{q, a}] (up to five). Answers {ok} or raises not_open (Ember's pages are not open to the public yet),
-- gone, no_name, bad_name, no_email, too_many, sales_off.
create function public.coach_hook_take(p_key text, p jsonb, p_net text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  h public.coach_hooks;
  first_ text := left(btrim(coalesce(p ->> 'first', '')), 40);
  last_ text := left(btrim(coalesce(p ->> 'last', '')), 40);
  email_ text := lower(btrim(coalesce(p ->> 'email', '')));
  ig_ text := left(regexp_replace(coalesce(p ->> 'ig', ''), '[^A-Za-z0-9_.]', '', 'g'), 30);
  ans jsonb := '[]'::jsonb;
  x jsonb;
  tag text;
  lead uuid;
begin
  if not public.coach_pages_public() then raise exception 'not_open'; end if;
  select * into h from public.coach_hooks k
   where k.key_hash = encode(extensions.digest(lower(btrim(coalesce(p_key, ''))), 'sha256'), 'hex');
  if h.id is null then raise exception 'gone'; end if;
  if first_ = '' then raise exception 'no_name'; end if;
  if first_ ~* '(https?:|www\.|://|<|>|@)' or last_ ~* '(https?:|www\.|://|<|>|@)' then raise exception 'bad_name'; end if;
  if email_ !~ '^[^@\s<>",;:()\\]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
     or char_length(email_) > 120 then
    raise exception 'no_email';
  end if;
  if not public.coach_page_limit('h:' || h.id::text, interval '1 hour', 60) then raise exception 'too_many'; end if;
  if coalesce(p_net, '') <> '' and not public.coach_page_limit('hn:' || h.id::text || ':' || left(p_net, 64), interval '1 hour', 60) then
    raise exception 'too_many';
  end if;
  if jsonb_typeof(p -> 'answers') = 'array' then
    for x in select y from jsonb_array_elements(p -> 'answers') y limit 10 loop
      if jsonb_typeof(x) = 'object' and btrim(coalesce(x ->> 'q', '')) <> '' and btrim(coalesce(x ->> 'a', '')) <> ''
         and not public.coach_hook_health(x ->> 'q') and jsonb_array_length(ans) < 5 then
        ans := ans || jsonb_build_array(jsonb_build_object('q', left(btrim(x ->> 'q'), 120), 'a', left(btrim(x ->> 'a'), 400)));
      end if;
    end loop;
  end if;
  tag := 'app-' || left(regexp_replace(lower(h.label), '[^a-z0-9]+', '-', 'g'), 30);
  if to_regprocedure('public.sales_lead_inbound(uuid, jsonb)') is null then raise exception 'sales_off'; end if;
  execute 'select public.sales_lead_inbound($1, $2)' into lead using h.coach_id, jsonb_strip_nulls(jsonb_build_object(
    'first', first_, 'last', last_, 'email', email_,
    'phone', nullif(left(regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+() -]', '', 'g'), 24), ''),
    'src', 'other', 'tag', tag, 'v', 'hook-1', 'form', tag,
    'note', 'Sent from ' || h.label,
    'answers', case when jsonb_array_length(ans) > 0 then ans end,
    'consent', jsonb_build_object('reply', true, 'how', 'another app', 'hook', h.label, 'at', now())));
  if ig_ <> '' then
    update public.coach_leads l set ig = ig_ where l.id = lead and coalesce(l.ig, '') = '';
  end if;
  update public.coach_hooks k set n = k.n + 1, last_at = now() where k.id = h.id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.mkt_hook_make(text) from public, anon;
revoke all on function public.mkt_hooks() from public, anon;
revoke all on function public.mkt_hook_drop(uuid) from public, anon;
grant execute on function public.mkt_hook_make(text) to authenticated;
grant execute on function public.mkt_hooks() to authenticated;
grant execute on function public.mkt_hook_drop(uuid) to authenticated;
revoke all on function public.coach_hook_take(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.coach_hook_take(text, jsonb, text) to service_role;
revoke all on function public.coach_hook_health(text) from public, anon;
