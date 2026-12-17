-- Marketing, rethought: round 1 (the owner's approval, 17 December 2026, "Build as written, three rounds", of
-- "Marketing, rethought: the plan": https://claude.ai/artifact/LebR4RnFTfK2BJyNeNRCT3). The coach's page is
-- rebuilt to win clients: a look of three, a look at the app the client would use, and the next open times of a
-- first call drawn on the page itself, so one tap books.
--
-- The rules that hold:
--   * times are Sales' own (sales_open_times, the same answer lead.html is given), only for a kind of call a lead
--     can book, and only while mkt_page_booking says the coach's booking is open; nothing about a call already
--     booked, and no name, is in them
--   * a preview draws the same, so the coach sees what visitors will
--   * coach_page_web keeps everything it said before (marketing_home's booking line included)

alter table public.coach_pages add column if not exists look text not null default 'clean';
alter table public.coach_pages drop constraint if exists coach_pages_look_check;
alter table public.coach_pages add constraint coach_pages_look_check check (look in ('clean', 'bold', 'photo'));
-- "See the app you'd use": three example screens, each marked Example; the coach can take it off
alter table public.coach_pages add column if not exists peek boolean not null default true;

-- The next open times of the first kind of call a lead can book: at most six, in the next fortnight.
create or replace function public.mkt_page_times(p_coach uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  t jsonb;
  d date := (now() at time zone 'UTC')::date;
  at_ jsonb;
begin
  if not public.mkt_page_booking(p_coach) then return null; end if;
  select z.t into t
    from jsonb_array_elements(case when jsonb_typeof(public.sales_settings(p_coach) #> '{calls,types}') = 'array'
           then public.sales_settings(p_coach) #> '{calls,types}' else '[]'::jsonb end) with ordinality x(v, i),
         lateral (select public.sales_call_type(p_coach, x.v ->> 'id') as t) z
   where z.t is not null and (z.t ->> 'pub')::boolean
   order by x.i
   limit 1;
  if t is null then return null; end if;
  select coalesce(jsonb_agg(s order by s), '[]'::jsonb) into at_
    from (select s from public.sales_open_times(p_coach, t ->> 'id', d, d + 14) s order by s limit 6) q;
  return jsonb_build_object('type', t ->> 'id', 'n', t ->> 'n', 'mins', (t ->> 'mins')::int,
                            'tz', public.sales_tz(public.sales_settings(p_coach) #>> '{calls,tz}'),
                            'at', at_);
end;
$$;
revoke all on function public.mkt_page_times(uuid) from public, anon, authenticated;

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
end;
$$;
