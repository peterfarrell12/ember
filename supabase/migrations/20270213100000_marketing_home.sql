-- Marketing: a home for the area, one sources report, and the page's own door to a call.
-- (Doctor Strange's Marketing research of 16 December 2026, Wave A: A1, A2, A4. Built without an approval
--  stop at the owner's word; everything public stays behind the switches that were already there.)
--
--   sales_figures(..., 'tag')  Sales' one function of figures, now also split by where a lead came from in
--                              full: its channel word, its link's code and whether it came in by itself or was
--                              added by hand ("ig|bio|in"). The same columns as every other split.
--   sales_pub_lead             a booking whose link carries one of the coach's own tracked link codes
--                              (&from=bio) is filed under that link and its channel, not under "booking page"
--   coach_page_web             says, as one yes or no, whether the coach's own booking page is open
--   mkt_sources(from, to)      the sources report: a row a link and a row a channel, from visit to client
--   mkt_admin_state()          what keeps Marketing's public side off, for an Ember admin
--
-- Nothing here reads a lead for Marketing: mkt_sources asks sales_figures, as the caller, and adds the page's
-- own visit counts and link names. No table is added.

-- ---------- Sales' figures, also by link ----------
create or replace function public.sales_figures(p_ws uuid, p_from date, p_to date, p_by text default '') returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  role text := public.sales_role(p_ws);
  me uuid := (select auth.uid());
  zone text := coalesce((select nullif(s.body ->> 'tz', '') from public.coach_sales_settings s where s.ws = p_ws), 'Europe/Dublin');
  t0 timestamptz;
  t1 timestamptz;
  res jsonb;
begin
  if role is null then raise exception 'not_allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'bad_period'; end if;
  if p_by not in ('', 'src', 'tag', 'setter', 'closer') then raise exception 'bad_by'; end if;
  begin
    t0 := (p_from::timestamp at time zone zone);
  exception when others then
    zone := 'Europe/Dublin';
    t0 := (p_from::timestamp at time zone zone);
  end;
  t1 := ((p_to + 1)::timestamp at time zone zone);

  with
  -- a seat reads only its own rows; the owner reads all
  ld as (
    select l.*, case p_by when 'src' then l.src when 'tag' then l.src || '|' || l.src_tag || '|' || case when l.consent <> '{}'::jsonb then 'in' else 'hand' end
                          when 'setter' then coalesce(l.setter::text, '')
                          when 'closer' then coalesce(l.closer::text, '') else '' end as k
      from public.coach_leads l
     where l.ws = p_ws and l.merged_into is null
       and (role = 'owner' or me in (l.setter, l.closer))
  ),
  cl as (
    select c.*, case p_by when 'src' then l.src when 'tag' then l.src || '|' || l.src_tag || '|' || case when l.consent <> '{}'::jsonb then 'in' else 'hand' end
                          when 'setter' then coalesce(c.setter::text, '')
                          when 'closer' then coalesce(c.closer::text, '') else '' end as k
      from public.coach_calls c join public.coach_leads l on l.id = c.lead_id
     where c.ws = p_ws and l.merged_into is null and (role = 'owner' or me in (c.setter, c.closer))
  ),
  sl as (
    select s.*, case p_by when 'src' then l.src when 'tag' then l.src || '|' || l.src_tag || '|' || case when l.consent <> '{}'::jsonb then 'in' else 'hand' end
                          when 'setter' then coalesce(s.setter::text, '')
                          when 'closer' then coalesce(s.closer::text, '') else '' end as k
      from public.coach_sales s join public.coach_leads l on l.id = s.lead_id
     where s.ws = p_ws and s.void_at is null and l.merged_into is null
       and (role = 'owner' or me in (s.setter, s.closer))
  ),
  first_show as (
    select distinct on (c.lead_id) c.lead_id, c.starts_at, c.k
      from cl c where c.outcome = 'showed' order by c.lead_id, c.starts_at
  ),
  keys as (
    select k from ld union select k from cl union select k from sl
  ),
  rows as (
    select q.k,
      (select count(*) from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1) as leads,
      (select count(*) from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1 and ld.first_touch is not null) as contacted,
      (select count(*) from cl where cl.k = q.k and cl.booked_at >= t0 and cl.booked_at < t1) as booked,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null) as due,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null and cl.outcome = 'showed') as showed,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null
          and cl.outcome is null and cl.starts_at < now()) as noout,
      (select count(*) from cl where cl.k = q.k and cl.starts_at >= t0 and cl.starts_at < t1 and cl.cancelled_at is null and cl.outcome = 'no_show') as noshow,
      (select count(*) from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1 and ld.first_touch is not null
          and not ld.imported and ld.old is null) as replied,
      (select round(percentile_cont(0.5) within group (order by public.sales_work_mins(p_ws, ld.created_at, ld.first_touch)))
         from ld where ld.k = q.k and ld.created_at >= t0 and ld.created_at < t1 and ld.first_touch is not null
          and not ld.imported and ld.old is null) as reply_med,
      (select count(*) from first_show f where f.k = q.k and f.starts_at >= t0 and f.starts_at < t1) as showed_leads,
      (select count(*) from first_show f where f.k = q.k and f.starts_at >= t0 and f.starts_at < t1
          and exists (select 1 from sl where sl.lead_id = f.lead_id)) as won_of_showed,
      (select count(*) from sl where sl.k = q.k and sl.won_at >= t0 and sl.won_at < t1) as won,
      (select coalesce(sum(sl.value), 0) from sl where sl.k = q.k and sl.won_at >= t0 and sl.won_at < t1) as contracted,
      (select coalesce(sum(p.amount), 0) from public.coach_sale_payments p join sl on sl.id = p.sale_id
        where sl.k = q.k and p.paid_on between p_from and p_to) as collected,
      (select coalesce(sum(p.amount), 0) from public.coach_sale_payments p join sl on sl.id = p.sale_id
        where sl.k = q.k and p.paid_on between p_from and p_to and p.amount < 0) as refunds,
      (select coalesce(sum(ld.value), 0) from ld where ld.k = q.k and ld.kind in ('booked', 'showed', 'offer')) as pipeline
    from keys q
  )
  select coalesce(jsonb_agg(jsonb_build_object('k', r.k, 'leads', r.leads, 'contacted', r.contacted, 'booked', r.booked,
      'due', r.due, 'showed', r.showed, 'noout', r.noout, 'noshow', r.noshow, 'replied', r.replied, 'replyMed', r.reply_med, 'showedLeads', r.showed_leads, 'wonOfShowed', r.won_of_showed,
      'won', r.won, 'contracted', r.contracted, 'collected', r.collected, 'refunds', r.refunds, 'pipeline', r.pipeline)
      order by r.leads desc, r.k), '[]'::jsonb)
    into res from rows r;
  -- someone in a seat sees money only when the owner has switched that on
  if not public.sales_money(p_ws) then
    select coalesce(jsonb_agg(x - 'contracted' - 'collected' - 'refunds' - 'pipeline'), '[]'::jsonb)
      into res from jsonb_array_elements(res) x;
  end if;
  return jsonb_build_object('from', p_from, 'to', p_to, 'by', p_by, 'tz', zone, 'rows', res);
end;
$$;

-- ---------- a booking through one of the coach's own links keeps that link ----------
create or replace function public.sales_pub_lead(p_ws uuid, p jsonb, p_src text, p_what text) returns public.coach_leads
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  first_ text := left(btrim(coalesce(p ->> 'first', '')), 40);
  last_ text := left(btrim(coalesce(p ->> 'last', '')), 40);
  email_ text := lower(left(btrim(coalesce(p ->> 'email', '')), 120));
  phone_ text := left(btrim(coalesce(p ->> 'phone', '')), 24);
  ig_ text := left(btrim(coalesce(p ->> 'ig', '')), 40);
  tag_ text := left(regexp_replace(coalesce(p ->> 'tag', ''), '[^A-Za-z0-9_.-]', '', 'g'), 40);
  consent_ jsonb := jsonb_build_object('at', now(), 'what', p_what, 'v', left(coalesce(p ->> 'cv', ''), 16),
                      'news', coalesce(p ->> 'news', '') = 'true');
  same uuid;
  src_ text := p_src;
  ch_ text;
begin
  if first_ = '' then raise exception 'no_name'; end if;
  if email_ !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'no_email'; end if;
  -- the word a link carried (&from=) that is one of this coach's own tracked links: the lead is filed under
  -- that link and its channel, as an enquiry through the same link would be
  if tag_ <> '' then
    select k.ch into ch_ from public.coach_page_links k where k.coach_id = p_ws and k.code = lower(tag_);
    if ch_ is not null then src_ := ch_; tag_ := lower(tag_); end if;
  end if;
  same := public.sales_same(p_ws, email_, phone_, ig_);
  if same is not null then
    update public.coach_leads
       set phone = case when phone = '' then phone_ else phone end,
           ig = case when ig = '' then ig_ else ig end,
           last = case when last = '' then last_ else last end,
           tz = case when tz = '' then left(coalesce(p ->> 'tz', ''), 40) else tz end,
           consent = consent || jsonb_build_object(p_what, consent_)
     where id = same returning * into l;
    return l;
  end if;
  insert into public.coach_leads (ws, first, last, email, phone, ig, tz, src, src_tag, stage, kind, consent)
    values (p_ws, first_, last_, email_, phone_, ig_, left(coalesce(p ->> 'tz', ''), 40), src_, tag_,
      public.sales_stage_of(p_ws, 'new'), 'new', jsonb_build_object(p_what, consent_))
    returning * into l;
  perform public.sales_event(l.id, l.ws, 'created', jsonb_build_object('how', p_what, 'src', src_));
  return l;
end;
$$;

-- ---------- the public page: is the coach's own booking page open? ----------
-- True only when Ember's switch for a lead's pages is on, the coach has switched their booking page on and
-- at least one kind of call can be booked by a visitor. The page then books through Ember, so where the
-- visitor came from is kept; otherwise it uses the coach's outside link, as before.
create function public.mkt_page_booking(p_coach uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select public.sales_pub_on(p_coach)
     and exists (select 1
                   from jsonb_array_elements(case when jsonb_typeof(public.sales_settings(p_coach) #> '{calls,types}') = 'array'
                          then public.sales_settings(p_coach) #> '{calls,types}' else '[]'::jsonb end) x,
                        lateral (select public.sales_call_type(p_coach, x ->> 'id') as t) z
                  where z.t is not null and (z.t ->> 'pub')::boolean);
$$;
revoke all on function public.mkt_page_booking(uuid) from public, anon, authenticated;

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
    'booking', public.mkt_page_booking(p.coach_id),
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

-- ---------- the sources report ----------
-- One row a tracked link and one a channel, for the dates given (in the workspace's own time zone, as every
-- Sales figure): visits, enquiries, calls booked, calls that happened, clients won and, for someone who may
-- see money, what was collected. Kinds of row:
--   link    one of the coach's links (kept, marked gone, once retired)
--   page    the page reached with no link, the booking page and the enquiry form
--   nolink  a channel known from the words another site put on the link, with no link of the coach's
--   hand    people the coach added by hand, by the channel the coach chose
--   gone    visits under a code no link has now
-- Visits are the page's own count and exist only for a link and the plain address; elsewhere the key is
-- absent, never nought. Lead figures come from sales_figures(..., 'tag') called as the person asking, so a
-- setter or closer gets only their own leads, no money unless the owner switched it on, and no visits.
create function public.mkt_sources(p_from date, p_to date, p_ws uuid default null) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  ws uuid := coalesce(p_ws, (select auth.uid()));
  role text;
  fig jsonb;
  own boolean;
  money boolean;
  res jsonb;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  role := public.sales_role(ws);
  if role is null then raise exception 'not_allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'bad_period'; end if;
  own := role = 'owner';
  money := public.sales_money(ws);
  fig := public.sales_figures(ws, p_from, p_to, 'tag');

  with s as (
    select split_part(x ->> 'k', '|', 1) as src, split_part(x ->> 'k', '|', 2) as tag,
           split_part(x ->> 'k', '|', 3) as how,
           coalesce((x ->> 'leads')::int, 0) as leads, coalesce((x ->> 'booked')::int, 0) as booked,
           coalesce((x ->> 'showed')::int, 0) as showed, coalesce((x ->> 'won')::int, 0) as won,
           coalesce((x ->> 'collected')::numeric, 0) as collected
      from jsonb_array_elements(fig -> 'rows') x
  ),
  lk as (
    select l.code, l.label, l.ch, l.gone from public.coach_page_links l where l.coach_id = ws
  ),
  v as (
    select x.code, sum(x.n)::bigint as n from public.coach_page_visits x
     where own and x.coach_id = ws and x.day between p_from and p_to group by x.code
  ),
  c as (
    select case when lk.code is not null then 'link' when s.how <> 'in' then 'hand'
                when s.src in ('page', 'book', 'form', 'download', '') then 'page' else 'nolink' end as kind,
           coalesce(lk.code, '') as code,
           case when lk.code is not null then lk.ch
                when s.src = '' then case when s.how = 'in' then 'page' else 'other' end
                else s.src end as src,
           s.leads, s.booked, s.showed, s.won, s.collected
      from s left join lk on s.tag <> '' and lk.code = s.tag
  ),
  g as (
    select c.kind, c.code, c.src, sum(c.leads) as leads, sum(c.booked) as booked, sum(c.showed) as showed,
           sum(c.won) as won, sum(c.collected) as collected
      from c group by c.kind, c.code, c.src
  ),
  o as (
    -- a link: listed even with nothing behind it while it is in use, so the coach sees every link they have
    select 'link' as kind, lk.code, lk.ch as src, lk.label, lk.gone, coalesce(v.n, 0) as visits, own as has_v,
           coalesce(g.leads, 0) as leads, coalesce(g.booked, 0) as booked, coalesce(g.showed, 0) as showed,
           coalesce(g.won, 0) as won, coalesce(g.collected, 0) as collected
      from lk left join g on g.kind = 'link' and g.code = lk.code left join v on v.code = lk.code
     where own or g.code is not null
    union all
    -- the plain address
    select 'page', '', 'page', '', false, coalesce((select v.n from v where v.code = ''), 0), own,
           coalesce(g.leads, 0), coalesce(g.booked, 0), coalesce(g.showed, 0), coalesce(g.won, 0), coalesce(g.collected, 0)
      from (select 1) one left join g on g.kind = 'page' and g.src = 'page'
    union all
    select g.kind, '', g.src, '', false, null, false, g.leads, g.booked, g.showed, g.won, g.collected
      from g where g.kind in ('nolink', 'hand') or (g.kind = 'page' and g.src <> 'page')
    union all
    select 'gone', v.code, 'other', v.code, true, v.n, true, 0, 0, 0, 0, 0
      from v where v.code <> '' and not exists (select 1 from lk where lk.code = v.code)
  )
  select jsonb_build_object(
      'rows', coalesce(jsonb_agg(
        jsonb_strip_nulls(jsonb_build_object('kind', o.kind, 'code', nullif(o.code, ''), 'src', o.src,
          'label', nullif(o.label, ''), 'gone', case when o.gone then true end,
          'visits', case when o.has_v then o.visits end,
          'leads', o.leads, 'booked', o.booked, 'showed', o.showed, 'won', o.won,
          'collected', case when money then o.collected end))
        order by o.won desc, o.leads desc, coalesce(o.visits, 0) desc, o.kind, o.src, o.code)
        filter (where (o.kind = 'link' and not o.gone) or coalesce(o.visits, 0) > 0 or o.leads > 0 or o.booked > 0
                      or o.showed > 0 or o.won > 0 or o.collected <> 0), '[]'::jsonb),
      'total', jsonb_strip_nulls(jsonb_build_object(
        'visits', case when own then coalesce(sum(o.visits), 0) end,
        'leads', coalesce(sum(o.leads), 0), 'booked', coalesce(sum(o.booked), 0),
        'showed', coalesce(sum(o.showed), 0), 'won', coalesce(sum(o.won), 0),
        'collected', case when money then coalesce(sum(o.collected), 0) end)))
    into res from o;
  return res || jsonb_build_object('from', p_from, 'to', p_to, 'tz', fig ->> 'tz', 'role', role);
end;
$$;
revoke all on function public.mkt_sources(date, date, uuid) from public, anon;
grant execute on function public.mkt_sources(date, date, uuid) to authenticated;

-- ---------- what keeps Marketing's public side off: for an Ember admin to read ----------
-- Each key is a switch and whether it is on, with three counts that name nobody. The two halves of PAGE_KEY
-- are asked of the Worker and of the `page` function by the app (a yes or a no, never the key).
create function public.mkt_admin_state() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  setting constant text := 'select coalesce((select s.value = ''true''::jsonb from public.ember_settings s where s.key = $1), $2)';
  pages boolean; marketing boolean; confirm boolean; sales boolean;
begin
  if me is null or not exists (select 1 from public.ember_admins a where a.user_id = me) then
    raise exception 'not_allowed';
  end if;
  execute setting into pages using 'pages_public', false;
  execute setting into marketing using 'email_marketing', false;
  execute setting into confirm using 'email_confirm', true;
  execute setting into sales using 'sales_public', false;
  return jsonb_build_object(
    'pages', pages, 'email', public.email_on(), 'marketing', marketing, 'confirm', confirm, 'sales', sales,
    'published', (select count(*) from public.coach_pages p where p.state = 'published'),
    'booking', (select count(*) from public.coach_sales_settings s where s.body #>> '{pub,on}' = 'true'),
    'senders', (select count(*) from public.email_senders s where s.reply_ok));
end;
$$;
revoke all on function public.mkt_admin_state() from public, anon;
grant execute on function public.mkt_admin_state() to authenticated;

-- The coach's own strip at the top of Marketing: four words, one for each thing a visitor can meet. A word is
-- 'none' (not set up), 'draft', 'closed', 'waiting' (the coach's part is done and Ember has not opened it yet),
-- 'paused' or 'live'. It names no setting and nobody at Ember: the app says only "Not open yet".
create function public.mkt_live() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  p public.coach_pages;
  pages boolean := public.coach_pages_public();
  page_ text;
  form_ text;
  book_ text;
  mail_ text;
  own_on boolean;
  has_type boolean;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into p from public.coach_pages x where x.coach_id = me;
  page_ := case when p.coach_id is null or coalesce(p.slug, '') = '' then 'none'
                when p.state <> 'published' then 'draft'
                when not pages then 'waiting' else 'live' end;
  form_ := case when page_ in ('none', 'draft') then page_
                when p.open is false then 'closed'
                else page_ end;
  own_on := coalesce(public.sales_settings(me) #>> '{pub,on}', '') = 'true';
  has_type := exists (
    select 1
      from jsonb_array_elements(case when jsonb_typeof(public.sales_settings(me) #> '{calls,types}') = 'array'
             then public.sales_settings(me) #> '{calls,types}' else '[]'::jsonb end) x,
           lateral (select public.sales_call_type(me, x ->> 'id') as t) z
     where z.t is not null and (z.t ->> 'pub')::boolean);
  book_ := case when not has_type then 'none'
                when not own_on then 'closed'
                when not public.sales_pub_live() then 'waiting' else 'live' end;
  -- the coach's own part first (a sender whose reply address is confirmed), then whether email is open at all
  mail_ := case when not exists (select 1 from public.email_senders x
                                  where x.coach_id = me and x.reply_ok and btrim(x.from_name) <> ''
                                    and btrim(x.biz) <> '' and btrim(x.addr) <> '') then 'none'
                else case public.mkt_ready(me)
                       when 'ok' then 'live' when 'paused' then 'paused' when 'no_sender' then 'none' else 'waiting' end
           end;
  return jsonb_build_object('page', page_, 'form', form_, 'booking', book_, 'email', mail_,
    'slug', coalesce(p.slug, ''));
end;
$$;
revoke all on function public.mkt_live() from public, anon;
grant execute on function public.mkt_live() to authenticated;
