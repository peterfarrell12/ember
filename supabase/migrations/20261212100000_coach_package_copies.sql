-- A client's own copy of a package.
--
-- A coach can change a package for one client without touching anyone else's: leave a step out for them, or
-- move a step to another day. The changes sit on the row that says the package was sent to that client
-- (coach_item_sends.mods, as { skip: [step ids], at: { step id: day } }), written only by the coach of the item,
-- and given to the client with the package. The app keeps only step ids the package has (packages.js,
-- pkgModsClean), so a change outlives nothing it names.

alter table public.coach_item_sends add column mods jsonb;
alter table public.coach_item_sends
  add constraint coach_item_sends_mods_small
  check (mods is null or (jsonb_typeof(mods) = 'object' and octet_length(mods::text) <= 4000));

-- the policy "sends: a coach sets the dates of their own" already lets the coach of the item update the row
grant update (mods) on public.coach_item_sends to authenticated;

-- the client: as before, with their own copy's changes to a package sent to them
create or replace function public.coach_library_for(p_link uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'kind', i.kind, 'title', i.title, 'body', i.body, 'folder', i.folder, 'pinned', i.pinned,
           'opened', s.opened_at is not null, 'done', s.done_at is not null,
           'start', coalesce(s.start_on, (s.sent_at at time zone 'utc')::date), 'paused', s.paused_on,
           'mods', s.mods
         ) order by i.pos, i.created_at), '[]'::jsonb)
    from public.coach_links l
    join public.coach_items i on i.coach_id = l.coach_id
    left join public.coach_item_sends s on s.item_id = i.id and s.link_id = l.id
   where l.id = p_link
     and l.client_id = (select auth.uid())
     and l.status in ('active', 'paused')
     and (i.to_all or coalesce(s.direct, false));
$$;
