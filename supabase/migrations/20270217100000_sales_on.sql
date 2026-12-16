-- Sales: the lead's side is switched on (owner's word, 16 December 2026: "turn them all on").
--
--   * ember_settings 'sales_public' becomes true, so a booking page, an enquiry form and a private link open
--     for every coach who has switched their own on (body.pub.on); a coach who has not is unchanged. Setting
--     it back to false in SQL closes them all again at once.
--   * Booking emails still wait for email sending itself (email_on()): nothing is queued until then.
--   * A call keeps the tick its closer made about a recording before Ember AI drafted notes from a pasted
--     transcript: body.recok = { at, v }, the version of the words ticked. The transcript is never kept.

update public.ember_settings set value = 'true'::jsonb where key = 'sales_public';
insert into public.ember_settings (key, value) values ('sales_public', 'true'::jsonb) on conflict (key) do nothing;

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
           -- kept the first time it is said, and again only when the words ticked have changed
           || case when coalesce(p ->> 'recok', '') ~ '^[a-z0-9-]{1,16}$'
                        and coalesce(body #>> '{recok,v}', '') <> (p ->> 'recok')
                   then jsonb_build_object('recok', jsonb_build_object('at', now(), 'v', p ->> 'recok'))
                   else '{}'::jsonb end
   where id = c.id;
end;
$$;
