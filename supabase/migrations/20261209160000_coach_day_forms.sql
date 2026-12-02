-- A form a coach puts on a day of a client's calendar (web/src/app/calplan.js): its answers are a row in
-- coach_checkins like any other form, of kind 'form', with the day it was set for as its period. One a day.
-- Readable only by the two people on the link, as before.
--
-- The function is the one from 20261209140000_coach_packages_videos.sql, unchanged but for the one kind added:
-- a package's form ('pkg') and a form on a day ('form') are both kept, each apart from the weekly check-in.

alter table public.coach_checkins drop constraint coach_checkins_kind_check;
alter table public.coach_checkins
  add constraint coach_checkins_kind_check check (kind in ('checkin', 'consult', 'self', 'screen', 'agree', 'pkg', 'form'));

create or replace function public.coach_checkin_send(p_week date, p_answers jsonb, p_figures jsonb, p_kind text default 'checkin', p_title text default '')
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  mine uuid;
  out_id uuid;
begin
  select l.id into mine from public.coach_links l where l.client_id = me and l.status = 'active';
  if mine is null then raise exception 'no_coach'; end if;
  if p_kind not in ('checkin', 'consult', 'self', 'screen', 'agree', 'pkg', 'form') then raise exception 'not_allowed'; end if;
  if octet_length(coalesce(p_answers, '[]'::jsonb)::text) + octet_length(coalesce(p_figures, '{}'::jsonb)::text) > 60000 then
    raise exception 'too_large';
  end if;
  if exists (select 1 from public.coach_checkins c where c.link_id = mine and c.kind = p_kind and c.week = p_week and c.feedback is not null) then
    raise exception 'already_answered';
  end if;
  insert into public.coach_checkins (link_id, week, kind, title, answers, figures)
    values (mine, p_week, p_kind, left(coalesce(p_title, ''), 80), coalesce(p_answers, '[]'::jsonb), coalesce(p_figures, '{}'::jsonb))
    on conflict (link_id, kind, week) do update
      set answers = excluded.answers, figures = excluded.figures, title = excluded.title, created_at = now()
    returning id into out_id;
  return out_id;
end;
$$;
