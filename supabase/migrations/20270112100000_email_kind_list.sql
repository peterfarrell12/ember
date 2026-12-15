-- The kinds of email are a table, so each feature adds its own in its own migration and none of
-- them has to rewrite a function that another feature also rewrites:
--
--   insert into public.email_kind_list (kind, stream) values ('my_kind', 'account')
--   on conflict (kind) do nothing;
--
-- and a layout of the same name in supabase/functions/_shared/mail-layouts.js. The stream is fixed
-- when the kind is first added: `account` is an email about the person's own enquiry, booking or
-- coaching in fixed words; `coach` is a coach's own words, which needs a consent record and gets
-- the footer and the unsubscribe link from the server. Nobody reads or writes this through the API.
create table public.email_kind_list (
  kind   text primary key check (kind ~ '^[a-z][a-z0-9_]{1,39}$'),
  stream text not null check (stream in ('account', 'coach'))
);
alter table public.email_kind_list enable row level security;
revoke all on public.email_kind_list from anon, authenticated;

insert into public.email_kind_list (kind, stream) values
  ('reply_confirm', 'account'),  -- a coach confirms the address replies go to
  ('sender_test', 'coach'),      -- a coach's test to themselves
  ('coach_news', 'coach'),       -- a broadcast's copy by email
  ('campaign', 'coach'),
  ('sequence', 'coach')
on conflict (kind) do nothing;

-- a kind's stream never changes once it is in: moving one from `coach` to `account` would let a
-- coach's words out without the consent check
create function public.email_kind_keep() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  raise exception 'an email kind keeps its name and its stream';
end;
$$;
create trigger email_kind_keep before update on public.email_kind_list
  for each row execute function public.email_kind_keep();

-- email_add reads the kinds here, as before
create or replace function public.email_kinds() returns table (kind text, stream text)
  language sql stable security definer set search_path = ''
as $$
  select k.kind, k.stream from public.email_kind_list k;
$$;
revoke all on function public.email_kinds() from public, anon, authenticated;
