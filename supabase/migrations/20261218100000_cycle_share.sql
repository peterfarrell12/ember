-- Cycle tracking, round 2: a client can share their cycle with their coach.
--
-- It is a fifth thing a link can share, apart from the four areas and never part of "share everything":
-- share.cycle is 1 (where they are in their cycle and their period days) or 2 (those, and the flow and
-- symptoms they log). It is kept only when the client chose one of those, so a link that shares none of it
-- looks exactly as it did before, and a coach cannot tell someone who does not track from someone who does
-- not share. The cycle itself never comes to a table of its own: like everything else a coach sees, it is
-- part of the copy the client's own app sends (coach_status.data), cut on their device.
--
-- Only the client can set it (coach_accept and coach_link_update already allow the share to be written by
-- the client alone), and changing it removes the copy the coach had, as changing any area does.

create or replace function public.coach_share_clean(p jsonb) returns jsonb
  language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'food', coalesce((p ->> 'food')::boolean, false),
    'training', coalesce((p ->> 'training')::boolean, false),
    'weight', coalesce((p ->> 'weight')::boolean, false),
    'recovery', coalesce((p ->> 'recovery')::boolean, false)
  ) || case
    when jsonb_typeof(p -> 'cycle') = 'number' and (p ->> 'cycle') in ('1', '2')
      then jsonb_build_object('cycle', (p ->> 'cycle')::int)
    else '{}'::jsonb
  end;
$$;
