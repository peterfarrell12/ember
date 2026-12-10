-- The coach's weeks of history are taken away when a client shares LESS, not whenever what is shared changes.
--
-- coach_weeks_clear() deleted every weekly summary of a link on any change to its share. A client's app only
-- ever writes this week and last week again, so a client who shared one more area, or chose to share their
-- cycle (which is not in a weekly summary at all), cost their coach every older week for good: the long view
-- in Progress, the eight weeks of habit bars, the check-in history's figures.
--
-- Now the summaries go only when the coaching ends or when one of the four areas a summary is cut by
-- (food, training, weight, recovery) is switched off. That is the case the delete was written for: the old
-- weeks hold figures the client no longer shares. Sharing more leaves them as they are; the weeks already
-- sent simply do not have the new area, which is true to what was shared at the time.
create or replace function public.coach_weeks_clear() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  a text;
  less boolean := false;
begin
  foreach a in array array['food', 'training', 'weight', 'recovery'] loop
    if (old.share -> a) = 'true'::jsonb and (new.share -> a) is distinct from 'true'::jsonb then
      less := true;
    end if;
  end loop;
  if new.status = 'ended' or less then
    delete from public.coach_weeks w where w.link_id = new.id;
  end if;
  return new;
end;
$$;
