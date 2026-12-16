-- Sales, round 4: keeping a pipeline tidy. Three things only the owner of a workspace does: bringing people
-- in from a file, joining two leads who are the same person, and doing one thing to several leads at once.
-- (Plan: "Sales area: the build plan", approved by the owner 15 December 2026.)
--
-- Each is a function, like everything in Sales: nobody reads or writes a sales table through the API. The
-- bulk function calls the functions a single change uses, so a rule is still written once.

-- ---------- people brought in from a file ----------
-- The app reads the file on the device and sends the rows the coach ticked: a first name is needed, the same
-- email, phone or Instagram name as someone already there is never added twice (and is not written on: a file
-- is not the person getting in touch again), and a source is the word the coach chose for the file, never a
-- cell. Every one is marked as brought in, and counts in the figures on the day its file gave (p.at, a day
-- gone by), or today where the file gave none.
create function public.sales_leads_import(p_ws uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  x jsonb;
  i integer := -1;
  added integer := 0;
  same integer[] := '{}';
  bad integer[] := '{}';
  v_first text;
  v_email text;
  v_phone text;
  v_ig text;
  v_note text;
  v_at timestamptz;
  new_id uuid;
  st text := public.sales_stage_of(p_ws, 'new');
begin
  if public.sales_role(p_ws) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 500 then raise exception 'bad_list'; end if;
  for x in select * from jsonb_array_elements(p) loop
    i := i + 1;
    v_first := left(btrim(coalesce(x ->> 'first', '')), 40);
    v_email := lower(left(btrim(coalesce(x ->> 'email', '')), 120));
    v_phone := left(regexp_replace(btrim(coalesce(x ->> 'phone', '')), '[^0-9+ ]', '', 'g'), 24);
    v_ig := left(public.sales_ig_key(x ->> 'ig'), 40);
    v_note := left(btrim(coalesce(x ->> 'note', '')), 2000);
    if v_first = '' or (v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
      bad := array_append(bad, i);
      continue;
    end if;
    v_at := case when coalesce(x ->> 'at', '') ~ '^\d{4}-\d{2}-\d{2}$' and (x ->> 'at')::date between date '2000-01-01' and current_date
                 then (x ->> 'at')::date + interval '12 hours' else now() end;
    if public.sales_same(p_ws, v_email, v_phone, v_ig) is not null then
      same := array_append(same, i);
      continue;
    end if;
    insert into public.coach_leads (ws, first, last, email, phone, ig, contact, country, src, src_tag, stage, kind,
        setter, tags, created_by, imported, created_at, stage_at)
      values (p_ws, v_first, left(btrim(coalesce(x ->> 'last', '')), 40), v_email, v_phone, v_ig,
        left(btrim(coalesce(x ->> 'contact', '')), 80), left(btrim(coalesce(x ->> 'country', '')), 40),
        left(btrim(coalesce(x ->> 'src', '')), 24), left(btrim(coalesce(x ->> 'tag', '')), 40), st, 'new',
        me, public.sales_tags(x -> 'tags'), me, true, v_at, v_at)
      returning id into new_id;
    perform public.sales_event(new_id, p_ws, 'created',
      jsonb_build_object('src', left(btrim(coalesce(x ->> 'src', '')), 24), 'how', 'import'), v_at);
    if v_note <> '' then
      perform public.sales_event(new_id, p_ws, 'note', jsonb_build_object('t', v_note));
      update public.coach_leads set last_at = now(), last_line = left(v_note, 140), last_dir = 'note' where id = new_id;
    end if;
    added := added + 1;
  end loop;
  return jsonb_build_object('added', added, 'same', to_jsonb(same), 'bad', to_jsonb(bad));
end;
$$;
revoke all on function public.sales_leads_import(uuid, jsonb) from public, anon;
grant execute on function public.sales_leads_import(uuid, jsonb) to authenticated;

-- ---------- two leads who are one person ----------
-- Everything the second holds moves to the first (the timeline, follow-ups, calls, forms and a sale), blanks
-- on the first are filled from the second, and the second is gone. What the first already says always
-- stands, its stage included. Two sales that both count, or two different clients, are never joined: the
-- owner sorts that out first.
create function public.sales_lead_merge(p_keep uuid, p_drop uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  k public.coach_leads;
  d public.coach_leads;
begin
  if p_keep is null or p_drop is null or p_keep = p_drop then raise exception 'not_found'; end if;
  -- in one order always, so two merges at once cannot wait on each other
  perform 1 from public.coach_leads x where x.id in (p_keep, p_drop) order by x.id for update;
  select * into k from public.coach_leads x where x.id = p_keep;
  select * into d from public.coach_leads x where x.id = p_drop;
  if k.id is null or d.id is null or k.ws <> d.ws or public.sales_role(k.ws) is distinct from 'owner' then
    raise exception 'not_found';
  end if;
  if exists (select 1 from public.coach_sales s where s.lead_id = k.id and s.void_at is null)
     and exists (select 1 from public.coach_sales s where s.lead_id = d.id and s.void_at is null) then
    raise exception 'two_sales';
  end if;
  if k.link_id is not null and d.link_id is not null and k.link_id <> d.link_id then raise exception 'two_clients'; end if;

  update public.coach_lead_events set lead_id = k.id where lead_id = d.id;
  update public.coach_lead_tasks set lead_id = k.id where lead_id = d.id;
  update public.coach_calls set lead_id = k.id where lead_id = d.id;
  update public.coach_lead_forms set lead_id = k.id where lead_id = d.id;
  update public.coach_sales set lead_id = k.id where lead_id = d.id;
  delete from public.coach_leads where id = d.id;

  update public.coach_leads l set
      last = case when l.last = '' then d.last else l.last end,
      email = case when l.email = '' then d.email else l.email end,
      phone = case when l.phone = '' then d.phone else l.phone end,
      ig = case when l.ig = '' then d.ig else l.ig end,
      handle = case when l.handle = '' then d.handle else l.handle end,
      contact = case when l.contact = '' then d.contact else l.contact end,
      country = case when l.country = '' then d.country else l.country end,
      tz = case when l.tz = '' then d.tz else l.tz end,
      -- the earlier of the two is where they first came from
      src = case when l.src = '' or (d.src <> '' and d.created_at < l.created_at) then d.src else l.src end,
      src_tag = case when l.src = '' or (d.src <> '' and d.created_at < l.created_at) then d.src_tag else l.src_tag end,
      value = coalesce(l.value, d.value),
      tags = (select coalesce(array_agg(t), '{}') from (select distinct t from unnest(l.tags || d.tags) t limit 8) s),
      qual = d.qual || l.qual,
      pin = coalesce(l.pin, d.pin),
      app = coalesce(l.app, d.app),
      invite_code = coalesce(l.invite_code, d.invite_code),
      link_id = coalesce(l.link_id, d.link_id),
      old = coalesce(l.old, d.old),
      noshow = l.noshow or d.noshow,
      consent = case when l.consent = '{}'::jsonb then d.consent else l.consent end,
      first_touch = least(l.first_touch, d.first_touch),
      last_line = case when d.last_at is not null and (l.last_at is null or d.last_at > l.last_at) then d.last_line else l.last_line end,
      last_dir = case when d.last_at is not null and (l.last_at is null or d.last_at > l.last_at) then d.last_dir else l.last_dir end,
      last_at = greatest(l.last_at, d.last_at),
      created_at = least(l.created_at, d.created_at)
    where l.id = k.id;
  perform public.sales_event(k.id, k.ws, 'merged',
    jsonb_build_object('n', btrim(d.first || ' ' || d.last)));
end;
$$;
revoke all on function public.sales_lead_merge(uuid, uuid) from public, anon;
grant execute on function public.sales_lead_merge(uuid, uuid) to authenticated;

-- ---------- one thing done to several leads ----------
-- p.do is one of: assign (p.setter, p.closer; a key left out is left as it is), tag and untag (p.tag),
-- stage (p.to, with what that stage needs in p as a single move takes it) and delete. Each lead goes through
-- the function a single change uses; one that it refuses is left as it was and not counted.
create function public.sales_leads_bulk(p_ws uuid, p_ids uuid[], p jsonb) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  what text := coalesce(p ->> 'do', '');
  tag text := left(btrim(coalesce(p ->> 'tag', '')), 24);
  l public.coach_leads;
  n integer := 0;
begin
  if public.sales_role(p_ws) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 200 then raise exception 'bad_list'; end if;
  if what not in ('assign', 'tag', 'untag', 'stage', 'delete') then raise exception 'bad_do'; end if;
  if what in ('tag', 'untag') and tag = '' then raise exception 'bad_do'; end if;
  if what = 'stage' and public.sales_kind(p_ws, p ->> 'to') is null then raise exception 'no_stage'; end if;
  for l in select * from public.coach_leads x where x.ws = p_ws and x.id = any(p_ids) and x.merged_into is null
            order by x.id loop
    begin
      if what = 'assign' then
        perform public.sales_lead_assign(l.id,
          case when p ? 'setter' then nullif(p ->> 'setter', '')::uuid else l.setter end,
          case when p ? 'closer' then nullif(p ->> 'closer', '')::uuid else l.closer end);
      elsif what = 'tag' then
        continue when tag = any(l.tags) or cardinality(l.tags) >= 8;
        update public.coach_leads set tags = array_append(tags, tag) where id = l.id;
      elsif what = 'untag' then
        continue when not tag = any(l.tags);
        update public.coach_leads set tags = array_remove(tags, tag) where id = l.id;
      elsif what = 'stage' then
        -- someone who said yes is moved one at a time, on their own page, never with a group
        continue when l.stage = p ->> 'to' or l.kind = 'won';
        perform public.sales_lead_move(l.id, p ->> 'to', p);
      else
        perform public.sales_lead_delete(l.id);
      end if;
      n := n + 1;
    exception when raise_exception then
      -- refused for this one (a setter who left, a move a stage does not take): the rest still go
      null;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.sales_leads_bulk(uuid, uuid[], jsonb) from public, anon;
grant execute on function public.sales_leads_bulk(uuid, uuid[], jsonb) to authenticated;
