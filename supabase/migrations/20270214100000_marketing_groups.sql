-- Marketing round 2, groups from Sales' outcomes (B1 of "Marketing: the research and the improved feature
-- set", https://claude.ai/artifact/UevdTFhRDz1WmtVJyPcZsU).
--
-- A group is still the choices, never the people: p_aud gains one more choice, `ready`, a word from a fixed
-- list. Who may be emailed is still mkt_state and, at the send, email_add: a lead with no consent is counted
-- as left out with that reason and is never emailed. No note, answer or health field is a filter.
--   'notnow'  said not now: a lead at a stage of the kind nurture
--   'nobook'  enquired, never booked: new or being worked, in for more than 7 days, with no call ever booked
--   'quiet'   went quiet: lost with the reason 'quiet', more than 30 days ago
--   'past'    past clients: someone whose coaching with this coach ended and who is not a client now. Their
--             news switch went off when the coaching ended, so only a consent that still stands reaches them.
-- A word outside the list matches nobody.

create or replace function public.mkt_audience_rows(p_ws uuid, p_aud jsonb)
  returns table (k text, kind text, first text, last text, email text, shown boolean, st text)
  language sql stable security definer set search_path = ''
as $$
  with a as (
    select coalesce(p_aud ->> 'who', '') as who, public.mkt_arr(p_aud -> 'stages', 20, 16) as stages,
           public.mkt_arr(p_aud -> 'src', 30, 24) as src, public.mkt_arr(p_aud -> 'tags', 50, 30) as tags,
           public.mkt_arr(p_aud -> 'only', 2000, 260) as only_,
           case when coalesce(p_aud ->> 'days', '') ~ '^[0-9]{1,4}$' then (p_aud ->> 'days')::integer end as days,
           coalesce(p_aud ->> 'ready', '') as ready
  ), m as (
    select distinct on (coalesce(p.email, p.k)) p.*
      from public.mkt_people(p_ws) p, a
      where (a.who = '' or p.kind = a.who)
        and (cardinality(a.stages) = 0 or p.stage = any (a.stages))
        and (cardinality(a.src) = 0 or p.src = any (a.src))
        and (cardinality(a.tags) = 0 or p.tags && a.tags)
        and (cardinality(a.only_) = 0 or p.k = any (a.only_))
        and (a.days is null or a.days = 0 or p.added >= now() - make_interval(days => a.days))
        and case a.ready
              when '' then true
              when 'notnow' then p.kind = 'lead' and p.skind = 'nurture'
              when 'nobook' then p.kind = 'lead' and p.skind in ('new', 'working')
                and p.added < now() - interval '7 days'
                and not exists (select 1 from public.coach_calls c where c.lead_id = p.lead_id)
              when 'quiet' then p.kind = 'lead' and p.skind = 'lost'
                and exists (select 1 from public.coach_leads l
                              where l.id = p.lead_id and l.lost_reason = 'quiet'
                                and l.stage_at < now() - interval '30 days')
              when 'past' then p.kind <> 'client'
                and exists (select 1 from public.coach_links k
                              join auth.users u on u.id = k.client_id
                              where k.coach_id = p_ws and k.status = 'ended' and k.client_id <> k.coach_id
                                and (public.email_clean(u.email) = p.email
                                     or k.id = (select l.link_id from public.coach_leads l where l.id = p.lead_id)))
              else false
            end
      order by coalesce(p.email, p.k), (p.kind = 'client') desc, p.added desc
  )
  select m.k, m.kind, m.first, m.last, m.email, m.shown, public.mkt_state(p_ws, m.email) from m;
$$;
revoke all on function public.mkt_audience_rows(uuid, jsonb) from public, anon, authenticated;

-- ---------- a direct message is a place of its own (B5) ----------
-- 'dm' joins the one list of sources: the site's own tags (site_src), a coach's tracked links
-- (coach_page_channels) and, in the app, SL_SRC, WP_CH and site/public/tags.js. Both functions are only
-- widened, so every row already kept still passes its check.
create or replace function public.site_src(p text) returns text
  language sql immutable set search_path = ''
as $$
  select case
    when p is null or btrim(p) = '' then ''
    when lower(btrim(p)) in ('ig', 'tt', 'fb', 'yt', 'li', 'wa', 'dm', 'email', 'ref', 'partner', 'client', 'friend', 'gym',
      'search', 'event', 'ad', 'qr', 'story', 'post', 'bio', 'social', 'other') then lower(btrim(p))
    else 'other'
  end;
$$;
create or replace function public.coach_page_channels() returns text[]
  language sql immutable set search_path = ''
as $$
  select array['ig', 'tt', 'fb', 'yt', 'wa', 'dm', 'li', 'email', 'partner', 'client', 'ref', 'friend', 'gym', 'search',
               'social', 'event', 'ad', 'qr', 'story', 'post', 'bio', 'other'];
$$;
