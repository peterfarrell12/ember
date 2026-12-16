-- Marketing round 2, a client's referral link (B3 of "Marketing: the research and the improved feature set",
-- https://claude.ai/artifact/UevdTFhRDz1WmtVJyPcZsU). Built with the app's FEATURES.referLink off: whether it
-- is offered at all, the client's wording and the coach's thank-you line are the owner's (decision 5).
--
-- A client of a coach with a published page can make a link of their own to that page:
-- embertrain.com/<address>?by=<token>. The token is random and names nobody. An enquiry that carries a live
-- token is marked as sent by the client's first name and initial for the coach, and counted for the client,
-- who is told a number and never who. Ember pays nothing, promises nothing and tracks no reward.
-- Nobody reads the table: a client has coach_ref_mine / coach_ref_on / coach_ref_off for their own row.

alter table public.coach_pages
  add column refer_line text not null default '' check (char_length(refer_line) <= 140);

create table public.coach_page_refs (
  link_id    uuid primary key references public.coach_links on delete cascade,
  coach_id   uuid not null references auth.users on delete cascade,
  client_id  uuid not null references auth.users on delete cascade,
  -- 'r' and twenty hex characters; null while the client has it switched off
  token      text unique check (token is null or token ~ '^r[0-9a-f]{20}$'),
  n          integer not null default 0 check (n >= 0),
  created_at timestamptz not null default now(),
  off_at     timestamptz
);
alter table public.coach_page_refs enable row level security;
revoke all on public.coach_page_refs from anon, authenticated;

-- the client's own active link to a coach who is not themselves, with that coach's page if it can be seen
create function public.coach_ref_place(p_me uuid) returns table (link_id uuid, coach_id uuid, slug text, line text, coach text)
  language sql stable security definer set search_path = ''
as $$
  select l.id, l.coach_id, p.slug, p.refer_line, p.name
    from public.coach_links l
    join public.coach_pages p on p.coach_id = l.coach_id
    where l.client_id = p_me and l.coach_id <> p_me and l.status = 'active'
      and p.state = 'published' and public.coach_pages_public()
    limit 1;
$$;
revoke all on function public.coach_ref_place(uuid) from public, anon, authenticated;

-- What "Share your coach" shows: null when there is nothing to share (no coach, no published page, pages not
-- open, or the coach is the person themselves), else { slug, coach, line, on, token, n }.
create function public.coach_ref_mine() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  pl record;
  r public.coach_page_refs;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into pl from public.coach_ref_place(me);
  if pl.link_id is null then return null; end if;
  select * into r from public.coach_page_refs x where x.link_id = pl.link_id;
  return jsonb_build_object('slug', pl.slug, 'coach', pl.coach, 'line', pl.line,
    'on', r.token is not null, 'token', r.token, 'n', coalesce(r.n, 0));
end;
$$;

-- make the link (a new token each time it is switched on, so an old one never comes back to life)
create function public.coach_ref_on() returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  pl record;
  t text := 'r' || encode(extensions.gen_random_bytes(10), 'hex');
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into pl from public.coach_ref_place(me);
  if pl.link_id is null then raise exception 'no_page'; end if;
  insert into public.coach_page_refs (link_id, coach_id, client_id, token)
    values (pl.link_id, pl.coach_id, me, t)
    on conflict (link_id) do update
      set token = coalesce(public.coach_page_refs.token, excluded.token), off_at = null;
  return public.coach_ref_mine();
end;
$$;

-- switch it off: the token is gone for good, the count is kept
create function public.coach_ref_off() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  update public.coach_page_refs set token = null, off_at = now() where client_id = me and token is not null;
end;
$$;

revoke all on function public.coach_ref_mine(), public.coach_ref_on(), public.coach_ref_off() from public, anon;
grant execute on function public.coach_ref_mine(), public.coach_ref_on(), public.coach_ref_off() to authenticated;

-- a link stops being active (the coaching ends, or sharing stops): the token dies with it
create function public.coach_ref_link_out() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is distinct from 'active' and old.status = 'active' then
    update public.coach_page_refs set token = null, off_at = now() where link_id = new.id and token is not null;
  end if;
  return new;
end;
$$;
create trigger coach_ref_link_out after update of status on public.coach_links
  for each row execute function public.coach_ref_link_out();

-- ---------- the enquiry ----------
-- The page's form already carries `by` (a name typed into a link, "?by=Ciara"). When `by` is shaped like a
-- token it is never kept as typed: a live one for this page's coach becomes the client's first name and
-- initial, and a dead or foreign one is dropped, so the enquiry is an ordinary one. With no tracked link and
-- no other site's words on it, such an enquiry's source is 'client' with the label 'referral', which is its
-- row in the sources report.
--
-- The form's own function is kept whole under another name and wrapped, so nothing of build thread 3's rules
-- is written out again here. A later migration that changes the enquiry changes coach_page_enquire_form.
alter function public.coach_page_enquire(text, jsonb, text) rename to coach_page_enquire_form;
revoke all on function public.coach_page_enquire_form(text, jsonb, text) from public, anon, authenticated, service_role;

create function public.coach_page_enquire(p_slug text, p jsonb, p_net text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  by_ text := btrim(coalesce(p ->> 'by', ''));
  r public.coach_page_refs;
  nm text;
  q jsonb := p;
  res jsonb;
begin
  if by_ ~ '^r[0-9a-f]{20}$' then
    select x.* into r
      from public.coach_page_refs x
      join public.coach_pages pg on pg.coach_id = x.coach_id
      join public.coach_links l on l.id = x.link_id
      where x.token = by_ and pg.slug = lower(btrim(coalesce(p_slug, ''))) and l.status = 'active';
    if r.link_id is null then
      q := q - 'by';
    else
      select btrim(l.client_name) into nm from public.coach_links l where l.id = r.link_id;
      nm := coalesce(nullif(split_part(nm, ' ', 1), ''), 'A client')
            || case when split_part(nm, ' ', 2) <> '' then ' ' || upper(left(split_part(nm, ' ', 2), 1)) || '.' else '' end;
      q := q || jsonb_build_object('by', left(nm, 40));
      if btrim(coalesce(q ->> 's', '')) = '' and jsonb_typeof(q -> 'utm') is distinct from 'object' then
        q := q || jsonb_build_object('utm', jsonb_build_object('src', 'client', 'source', 'client', 'campaign', 'referral'));
      end if;
    end if;
  end if;
  res := public.coach_page_enquire_form(p_slug, q, p_net);
  if r.link_id is not null and coalesce((res ->> 'ok')::boolean, false) then
    update public.coach_page_refs set n = n + 1 where link_id = r.link_id;
  end if;
  return res;
end;
$$;
revoke all on function public.coach_page_enquire(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.coach_page_enquire(text, jsonb, text) to service_role;
