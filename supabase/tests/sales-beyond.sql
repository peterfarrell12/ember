-- Sales, rebuilt (round 4): sources by clients who stay (sales_stay).
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-beyond.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.refused(q text, why text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm like '%' || why || '%';
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000cd0', 'owner@stay.invalid'),
  ('00000000-0000-0000-0000-000000000cd1', 'a@stay.invalid'),
  ('00000000-0000-0000-0000-000000000cd2', 'b@stay.invalid'),
  ('00000000-0000-0000-0000-000000000cd3', 'c@stay.invalid'),
  ('00000000-0000-0000-0000-000000000cd4', 'd@stay.invalid'),
  ('00000000-0000-0000-0000-000000000cd9', 'stranger@stay.invalid');

-- four clients who came through Sales, accepted 120 days ago (three from Instagram, one from a referral), and one
-- accepted 20 days ago: one Instagram client left after a month, one was moved to another coach of the team
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, accepted_at, ended_at, ended_by) values
  ('00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-000000000cd0', '00000000-0000-0000-0000-000000000cd1', 'stay-a', 'active', 'Coach', now() - interval '120 days', null, null),
  ('00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-000000000cd0', '00000000-0000-0000-0000-000000000cd2', 'stay-b', 'ended', 'Coach', now() - interval '120 days', now() - interval '90 days', 'client'),
  ('00000000-0000-0000-0000-0000000001a3', '00000000-0000-0000-0000-000000000cd0', '00000000-0000-0000-0000-000000000cd3', 'stay-c', 'ended', 'Coach', now() - interval '120 days', now() - interval '100 days', 'move'),
  ('00000000-0000-0000-0000-0000000001a4', '00000000-0000-0000-0000-000000000cd0', '00000000-0000-0000-0000-000000000cd4', 'stay-d', 'active', 'Coach', now() - interval '20 days', null, null);
insert into public.coach_leads (ws, first, src, stage, kind, link_id) values
  ('00000000-0000-0000-0000-000000000cd0', 'Aoife', 'ig', 'won', 'won', '00000000-0000-0000-0000-0000000001a1'),
  ('00000000-0000-0000-0000-000000000cd0', 'Brian', 'ig', 'won', 'won', '00000000-0000-0000-0000-0000000001a2'),
  ('00000000-0000-0000-0000-000000000cd0', 'Ciara', 'ig', 'won', 'won', '00000000-0000-0000-0000-0000000001a3'),
  ('00000000-0000-0000-0000-000000000cd0', 'Dara', 'ref', 'won', 'won', '00000000-0000-0000-0000-0000000001a4'),
  ('00000000-0000-0000-0000-000000000cd0', 'Eoin', 'ig', 'new', 'new', null);

do $$
declare
  r jsonb;
  ig jsonb;
  rf jsonb;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-000000000cd0');
  set local role authenticated;
  r := public.sales_stay('00000000-0000-0000-0000-000000000cd0', current_date - 200, current_date, 'src');
  select e into ig from jsonb_array_elements(r -> 'rows') e where e ->> 'k' = 'ig';
  select e into rf from jsonb_array_elements(r -> 'rows') e where e ->> 'k' = 'ref';
  assert (ig ->> 'joined')::int = 3, 'three Instagram clients joined';
  assert (ig ->> 'due')::int = 3, 'all three have reached three months';
  assert (ig ->> 'stayed')::int = 2, 'one left after a month; the one moved within the team stayed';
  assert (rf ->> 'joined')::int = 1 and (rf ->> 'due')::int = 0, 'the referral is too new to count';
  assert jsonb_array_length(r -> 'rows') = 2, 'a lead who never became a client is not counted';

  r := public.sales_stay('00000000-0000-0000-0000-000000000cd0', current_date - 60, current_date, '');
  assert (r -> 'rows' -> 0 ->> 'joined')::int = 1, 'the period is by the day they joined';

  assert pg_temp.refused($q$select public.sales_stay('00000000-0000-0000-0000-000000000cd0', current_date, current_date, 'tag')$q$, 'bad_by'), 'only src, setter, closer or nothing';
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-000000000cd9');
  set local role authenticated;
  assert pg_temp.refused($q$select public.sales_stay('00000000-0000-0000-0000-000000000cd0', current_date - 200, current_date, 'src')$q$, 'not_allowed'), 'someone outside the workspace reads nothing';
  reset role;
end;
$$;

-- the package page a lead opens: only a package put on a page, its price only where shown, nothing else of it
insert into public.coach_pages (coach_id, slug, name) values ('00000000-0000-0000-0000-000000000cd0', 'stay-coach', 'Coach Stay');
insert into public.coach_sales_settings (ws, body) values ('00000000-0000-0000-0000-000000000cd0', '{}'::jsonb)
  on conflict (ws) do nothing;
update public.coach_sales_settings set body = body || jsonb_build_object(
  'cur', 'EUR',
  'pub', jsonb_build_object('on', true, 'form', true),
  'offers', jsonb_build_array(
    jsonb_build_object('id', 'o1', 'n', '12 weeks', 'value', 499, 'dep', 100, 'inst', 3, 'months', 3, 'pay', 'https://pay.example.com/x',
      'page', true, 'about', 'Twelve weeks, one to one.', 'points', jsonb_build_array('A plan each week', '', 'Check-ins', 7)),
    jsonb_build_object('id', 'o2', 'n', 'Monthly', 'value', 150, 'page', true, 'price', true),
    jsonb_build_object('id', 'o3', 'n', 'Hidden', 'value', 99)))
 where ws = '00000000-0000-0000-0000-000000000cd0';

do $$
declare
  r jsonb;
begin
  set local role anon;
  r := public.sales_pub_offer('stay-coach', 'o1');
  assert r ->> 'name' = 'Coach Stay', 'the coach is named';
  assert r #>> '{offer,n}' = '12 weeks' and (r #>> '{offer,months}')::int = 3, 'the package and its months';
  assert r #> '{offer,points}' = '["A plan each week", "Check-ins"]'::jsonb, 'only the words written as points';
  assert r #> '{offer,price}' = 'null'::jsonb, 'no price unless the owner chose to show it';
  assert r::text not like '%pay.example%' and r::text not like '%"dep"%' and r::text not like '%inst%', 'no payment link, deposit or instalments';
  assert (r ->> 'enquiry')::boolean, 'the enquiry form is on';
  r := public.sales_pub_offer('stay-coach', 'o2');
  assert (r #>> '{offer,price}')::numeric = 150 and r #>> '{offer,cur}' = 'EUR', 'a price shown by choice';
  assert public.sales_pub_offer('stay-coach', 'o3') ->> 'error' = 'no_offer', 'a package not put on a page is not there';
  assert public.sales_pub_offer('nobody-here', 'o1') ->> 'error' = 'not_found', 'no such page';
  reset role;
  update public.ember_settings set value = 'false'::jsonb where key = 'sales_public';
  set local role anon;
  assert public.sales_pub_offer('stay-coach', 'o1') ->> 'error' = 'off', 'Ember''s switch closes it';
  reset role;
  update public.ember_settings set value = 'true'::jsonb where key = 'sales_public';
end;
$$;

select 'all checks passed' as result;
rollback;
