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
