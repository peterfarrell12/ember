-- Meal plans: a menu grows from one week to as many as four, each meal with a swap or two the coach allows
-- (web/src/app/mealplan.js). Nothing new is stored: a plan is still a library item of kind 'menu', and a
-- client's first day on it is the start_on that packages added to coach_item_sends, written only by the coach.
-- What changes here is room: four weeks of meals with their swaps do not fit in the 30,000 bytes every other
-- item is held to, so a menu alone may be up to 120,000.

alter table public.coach_items drop constraint coach_items_body_check;
alter table public.coach_items
  add constraint coach_items_body_check
  check (
    jsonb_typeof(body) = 'object'
    and octet_length(body::text) <= case when kind = 'menu' then 120000 else 30000 end
  );
