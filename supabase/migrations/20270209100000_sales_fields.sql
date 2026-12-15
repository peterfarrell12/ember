-- Sales, the research build: fields testing found missing on a lead (feature B8).
-- A lead already holds a second handle, a country and a time zone (20270102100000); the import now brings
-- them in too. A time zone that Postgres does not know is left empty, never kept as typed.
create or replace function public.sales_leads_import(p_ws uuid, p jsonb) returns jsonb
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
    insert into public.coach_leads (ws, first, last, email, phone, ig, handle, tz, contact, country, src, src_tag, stage, kind,
        setter, tags, created_by, imported, created_at, stage_at)
      values (p_ws, v_first, left(btrim(coalesce(x ->> 'last', '')), 40), v_email, v_phone, v_ig,
        left(btrim(coalesce(x ->> 'handle', '')), 60),
        case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = btrim(coalesce(x ->> 'tz', '')))
             then left(btrim(x ->> 'tz'), 40) else '' end,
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

-- ---------- the agreement's two ticks on a sale (feature B5) ----------
-- "Agreement sent" and "Agreement signed" are the team's own notes, kept with the day each was ticked. No
-- amount is in them, so a seat with no money reads them too. What an offer's payment link is stays in the
-- workspace's settings body with the offer; Ember takes no payment and opens no link for a lead.
create or replace function public.sales_sale_json(s public.coach_sales) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select case when s.id is null then null
    when not public.sales_money(s.ws) then
      jsonb_build_object('id', s.id, 'lead', s.lead_id, 'wonAt', s.won_at, 'offer', s.offer, 'call', s.call_id,
        'setter', s.setter, 'closer', s.closer, 'note', coalesce(s.body ->> 'note', ''), 'agr', coalesce(s.body -> 'agr', '{}'::jsonb), 'money', false)
    else
      jsonb_build_object('id', s.id, 'lead', s.lead_id, 'wonAt', s.won_at, 'offer', s.offer, 'call', s.call_id,
        'setter', s.setter, 'closer', s.closer, 'note', coalesce(s.body ->> 'note', ''), 'agr', coalesce(s.body -> 'agr', '{}'::jsonb), 'money', true,
        'value', s.value, 'plan', coalesce(s.body -> 'plan', '{}'::jsonb),
        'pays', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'on', p.paid_on, 'amount', p.amount,
                   'cur', p.currency, 'how', p.how, 'note', coalesce(p.note, ''), 'ref', coalesce(p.ref, ''),
                   'src', p.src) order by p.paid_on, p.created_at)
                   from public.coach_sale_payments p where p.sale_id = s.id), '[]'::jsonb))
  end;
$$;

create or replace function public.sales_sale_save(p_lead uuid, p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  s public.coach_sales;
  role text;
  money boolean;
  v numeric;
  body_ jsonb;
begin
  select * into l from public.coach_leads x where x.id = p_lead for update;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  role := public.sales_role(l.ws);
  if role = 'setter' then raise exception 'not_allowed'; end if;
  select * into s from public.coach_sales x where x.lead_id = l.id and x.void_at is null
   order by x.won_at desc limit 1 for update;
  if s.id is null then raise exception 'no_sale'; end if;
  money := public.sales_money(l.ws);
  body_ := s.body;
  if p ? 'note' then
    body_ := body_ || jsonb_build_object('note', left(btrim(coalesce(p ->> 'note', '')), 1200));
  end if;
  -- the agreement: two ticks, each the team's own note of the day it was sent and the day it was signed
  if jsonb_typeof(p -> 'agr') = 'object' then
    body_ := body_ || jsonb_build_object('agr', jsonb_strip_nulls(jsonb_build_object(
      'sent', case when coalesce(p #>> '{agr,sent}', '') = 'true' then coalesce(body_ #>> '{agr,sent}', current_date::text) end,
      'signed', case when coalesce(p #>> '{agr,signed}', '') = 'true' then coalesce(body_ #>> '{agr,signed}', current_date::text) end)));
  end if;
  if money and p ? 'plan' then
    body_ := body_ || jsonb_build_object('plan', public.sales_plan_clean(p -> 'plan'));
  end if;
  v := s.value;
  if money and p ? 'value' then
    v := case when public.sales_money_num(p ->> 'value') >= 0 then public.sales_money_num(p ->> 'value') end;
  end if;
  update public.coach_sales
     set value = v, body = body_,
         offer = case when p ? 'offer' then left(btrim(coalesce(p ->> 'offer', '')), 60) else offer end
   where id = s.id returning * into s;
  if money and p ? 'value' then update public.coach_leads set value = v where id = l.id; end if;
  perform public.sales_event(l.id, l.ws, 'sale_set', jsonb_strip_nulls(jsonb_build_object('offer', nullif(s.offer, ''),
    'value', case when money and p ? 'value' then true end,
    'inst', case when p ? 'plan' then jsonb_array_length(coalesce(body_ #> '{plan,inst}', '[]'::jsonb)) end,
    'note', case when p ? 'note' then true end, 'agr', case when p ? 'agr' then body_ -> 'agr' end)));
  return public.sales_sale_json(s);
end;
$$;

-- ---------- a recording's link on a call (feature C6) ----------
-- The team's own link to a recording made elsewhere (Zoom, Meet, Loom): https only, opened outside Ember.
-- Ember records and transcribes nothing. A call saved by an app that does not send it keeps the link it had.
create or replace function public.sales_call_get(p_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  l public.coach_leads;
begin
  select * into c from public.coach_calls x where x.id = p_id;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  return public.sales_call_json(c) || jsonb_build_object('notes', coalesce(c.body ->> 'notes', ''), 'rec', coalesce(c.body ->> 'rec', ''),
    'obj', coalesce(c.body -> 'obj', '[]'::jsonb), 'sale', (select s.id from public.coach_sales s
       where s.call_id = c.id and s.void_at is null limit 1));
end;
$$;

create or replace function public.sales_call_note(p_id uuid, p jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_calls;
  l public.coach_leads;
  obj jsonb;
begin
  select * into c from public.coach_calls x where x.id = p_id for update;
  select * into l from public.coach_leads x where x.id = c.lead_id;
  if c.id is null or l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if c.cancelled_at is not null then raise exception 'closed'; end if;
  select coalesce(jsonb_agg(v), '[]'::jsonb) into obj
    from (select distinct left(v, 16) as v from jsonb_array_elements_text(
            case when jsonb_typeof(p -> 'obj') = 'array' then p -> 'obj' else '[]'::jsonb end) v
           where v ~ '^[a-z_]{2,16}$' limit 8) q;
  update public.coach_calls
     set body = body || jsonb_build_object('notes', left(coalesce(p ->> 'notes', ''), 6000), 'obj', obj)
           || case when p ? 'rec' then jsonb_build_object('rec',
                case when btrim(p ->> 'rec') ~ '^https://[^\s<>"'']{4,250}$' then btrim(p ->> 'rec') else '' end)
              else '{}'::jsonb end
   where id = c.id;
end;
$$;
