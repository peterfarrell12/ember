-- Sales, rebuilt (round 1): booking in one step. A coach says how long a first call is and when they are free,
-- and the workspace has a kind of call a lead can book, its hours and its booking page switched on. Marketing's
-- "Book a first call" uses this instead of writing the whole settings body (sales_settings_save replaces it).
--
-- The rules:
--   * only the owner, for their own workspace;
--   * one call type with the id 'quick' is added or brought up to date; every other kind of call stays as it was,
--     and a workspace that already has eight kinds and no 'quick' one is refused (too_many);
--   * the week is written only where the workspace has no hours yet, unless p_replace is true; every window is
--     checked ('0' to '6' by Postgres's day of the week, Sunday 0, each [from, to] as HH:MM with from before to);
--   * the time zone is set only where none is, and only to one Postgres knows;
--   * the coach's own booking page is switched on (pub.on); Ember's switch (sales_public) is left alone, so the
--     answer says whether a visitor can now book (mkt_page_booking).
-- A lock on the settings row means two presses at once cannot lose each other's change.

create function public.sales_week_clean(p jsonb) returns jsonb
  language plpgsql immutable set search_path = ''
as $$
declare
  out jsonb := '{}'::jsonb;
  d text;
  w jsonb;
  ok jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return null; end if;
  for d in select jsonb_object_keys(p) loop
    if d !~ '^[0-6]$' then return null; end if;
    if jsonb_typeof(p -> d) <> 'array' then return null; end if;
    ok := '[]'::jsonb;
    for w in select x from jsonb_array_elements(p -> d) x loop
      if jsonb_typeof(w) <> 'array' or jsonb_array_length(w) <> 2
         or coalesce(w ->> 0, '') !~ '^([01]\d|2[0-3]):[0-5]\d$'
         or coalesce(w ->> 1, '') !~ '^([01]\d|2[0-3]):[0-5]\d$'
         or (w ->> 0) >= (w ->> 1) then
        return null;
      end if;
      ok := ok || jsonb_build_array(w);
    end loop;
    if jsonb_array_length(ok) > 6 then return null; end if;
    out := out || jsonb_build_object(d, ok);
  end loop;
  return out;
end;
$$;
revoke all on function public.sales_week_clean(jsonb) from public, anon, authenticated;

create function public.sales_call_type_quick(p_len int, p_week jsonb default null, p_name text default null,
                                             p_desc text default null, p_tz text default null,
                                             p_replace boolean default false)
  returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  nb jsonb;
  calls jsonb;
  types jsonb;
  t jsonb;
  had jsonb;
  wk jsonb;
  hours_set boolean;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if public.sales_role(me) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  if p_len is null then raise exception 'bad_length'; end if;
  if p_week is not null then
    wk := public.sales_week_clean(p_week);
    if wk is null then raise exception 'bad_week'; end if;
  end if;

  insert into public.coach_sales_settings (ws, body) values (me, '{}'::jsonb) on conflict (ws) do nothing;
  select s.body into nb from public.coach_sales_settings s where s.ws = me for update;
  nb := case when jsonb_typeof(nb) = 'object' then nb else '{}'::jsonb end;
  calls := case when jsonb_typeof(nb -> 'calls') = 'object' then nb -> 'calls' else '{}'::jsonb end;
  types := case when jsonb_typeof(calls -> 'types') = 'array' then calls -> 'types' else '[]'::jsonb end;

  select x into had from jsonb_array_elements(types) x where x ->> 'id' = 'quick' limit 1;
  if had is null and jsonb_array_length(types) >= 8 then raise exception 'too_many'; end if;

  t := coalesce(had, jsonb_build_object('before', 0, 'after', 10, 'notice', 24, 'ahead', 14,
                                        'where', 'Video call', 'link', '', 'qs', '[]'::jsonb))
       || jsonb_build_object(
            'id', 'quick',
            'n', left(coalesce(nullif(btrim(p_name), ''), had ->> 'n', 'First call'), 40),
            'mins', least(greatest(p_len, 5), 240),
            'pub', true, 'on', true);
  if p_desc is not null then
    t := t || jsonb_build_object('about', left(btrim(p_desc), 300));
  end if;

  types := coalesce((select jsonb_agg(case when x ->> 'id' = 'quick' then t else x end)
                       from jsonb_array_elements(types) x), '[]'::jsonb);
  if had is null then types := types || jsonb_build_array(t); end if;
  calls := calls || jsonb_build_object('types', types);

  hours_set := jsonb_typeof(calls -> 'week') = 'object'
               and exists (select 1 from jsonb_each(calls -> 'week') e
                            where jsonb_typeof(e.value) = 'array' and jsonb_array_length(e.value) > 0);
  if wk is not null and (p_replace or not hours_set) then
    calls := calls || jsonb_build_object('week', wk);
  end if;

  if coalesce(calls ->> 'tz', '') = '' and p_tz is not null
     and exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_tz) then
    calls := calls || jsonb_build_object('tz', p_tz);
  end if;

  nb := nb || jsonb_build_object('calls', calls)
               || jsonb_build_object('pub', (case when jsonb_typeof(nb -> 'pub') = 'object' then nb -> 'pub'
                                                  else '{}'::jsonb end) || '{"on": true}'::jsonb);
  update public.coach_sales_settings s set body = nb, updated_at = now() where s.ws = me;

  return jsonb_build_object('ok', true, 'type_id', 'quick', 'booking', public.mkt_page_booking(me),
                            'hours', wk is not null and (p_replace or not hours_set),
                            'type', t);
end;
$$;
revoke all on function public.sales_call_type_quick(int, jsonb, text, text, text, boolean) from public, anon;
grant execute on function public.sales_call_type_quick(int, jsonb, text, text, text, boolean) to authenticated;
