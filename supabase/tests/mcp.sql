-- Ember as a connector: whose diary a key opens, what stays out of it, and who may make or use one.
-- Runs in one transaction and rolls everything back. Against the local Supabase: npm run test:mcp
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0a1', 'mine@test.invalid'),
  ('00000000-0000-0000-0000-00000000c0a2', 'theirs@test.invalid');
insert into public.user_docs (user_id, kind, id, data) values
  ('00000000-0000-0000-0000-00000000c0a1', 'profile', '', '{"t":{"k":2400},"xp":10,"wh":{"on":true},"dob":"1990-01-01","cy":{"a":1},"hist":{"2027-01-05":{"n":2,"k":2000,"hv":55,"sl":7,"st":9000}}}'),
  ('00000000-0000-0000-0000-00000000c0a1', 'days', '2027-01-05', '{"date":"2027-01-05","e":[{"n":"Mine"}],"w":500,"note":"PRIVATE"}'),
  ('00000000-0000-0000-0000-00000000c0a1', 'days', '2026-06-01', '{"date":"2026-06-01","e":[{"n":"Long ago"}]}'),
  ('00000000-0000-0000-0000-00000000c0a1', 'cl', 'c1', '{"name":"CLIENT"}'),
  ('00000000-0000-0000-0000-00000000c0a1', 'meta', 'train', '{"sess":[{"d":"2027-01-05","n":"Push"},{"d":"2026-06-01","n":"Old"}],"ready":{"2027-01-05":{"score":60}}}'),
  ('00000000-0000-0000-0000-00000000c0a2', 'profile', '', '{"t":{"k":1800}}'),
  ('00000000-0000-0000-0000-00000000c0a2', 'days', '2027-01-05', '{"date":"2027-01-05","e":[{"n":"THEIRS"}]}');

do $$
declare k text; k2 text; r jsonb; f text; who text;
begin
  k := public.mcp_make('Mine@test.invalid');
  if k !~ '^[0-9a-f]{64}$' then raise exception 'the key should be 64 hex characters'; end if;
  if exists (select 1 from public.mcp_keys m where m.hash = k) then raise exception 'the key itself must not be stored'; end if;

  r := public.mcp_read(k, '2027-01-01', '2027-01-10');
  if r #>> '{days,0,e,0,n}' is distinct from 'Mine' or jsonb_array_length(r -> 'days') <> 1 then
    raise exception 'the key should open its own days and only those asked for: %', r; end if;
  if r #>> '{sess,0,n}' is distinct from 'Push' or jsonb_array_length(r -> 'sess') <> 1 then
    raise exception 'sessions should be those asked for: %', r; end if;
  if r #>> '{profile,hist,2027-01-05,n}' is distinct from '2' then raise exception 'whether a day was logged should come'; end if;
  if r::text ~ 'THEIRS|CLIENT|PRIVATE|"wh"|"cy"|"dob"|"hv"|"sl"|"st"|ready' then raise exception 'something came that should not: %', r; end if;

  -- a key nobody has, or that is not one
  if public.mcp_read(repeat('0', 64), '2027-01-01', '2027-01-10') is not null
     or public.mcp_read('x', '2027-01-01', '2027-01-10') is not null
     or public.mcp_read(null, '2027-01-01', '2027-01-10') is not null then
    raise exception 'an unknown key should open nothing'; end if;
  begin
    perform public.mcp_read(k, '2026-01-01', '2027-01-10');
    raise exception 'too long a run of days should be refused';
  exception when raise_exception then
    if sqlerrm <> 'bad_range' then raise; end if;
  end;

  -- a new key replaces the old one; the other account's opens the other account
  k2 := public.mcp_make('mine@test.invalid');
  if public.mcp_read(k, '2027-01-01', '2027-01-10') is not null then raise exception 'the old key should stop at once'; end if;
  if public.mcp_read(k2, '2027-01-01', '2027-01-10') is null then raise exception 'the new key should work'; end if;
  begin
    perform public.mcp_make('nobody@test.invalid');
    raise exception 'made';
  exception when no_data_found then null;
  end;

  -- nobody makes or uses a key through the API but the server function, which only reads
  foreach who in array array['anon', 'authenticated'] loop
    foreach f in array array['public.mcp_make(text)', 'public.mcp_read(text, date, date)'] loop
      if has_function_privilege(who, f, 'execute') then raise exception '% may call %', who, f; end if;
    end loop;
    if has_table_privilege(who, 'public.mcp_keys', 'select') then raise exception '% may read the keys', who; end if;
  end loop;
  if has_function_privilege('service_role', 'public.mcp_make(text)', 'execute') then raise exception 'the server may make a key'; end if;
  if not has_function_privilege('service_role', 'public.mcp_read(text, date, date)', 'execute') then raise exception 'the server cannot read'; end if;
end;
$$;

\echo all checks passed
rollback;
