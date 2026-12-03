-- Ember emails a coach's invitation (coach onboarding round 2, owner's approval 3 December 2026).
--
-- A coach who gives a client's email with an invitation can have Ember send it. The `invite` server function
-- does the sending, and only when the owner has set up an email sender (RESEND_API_KEY and EMAIL_FROM are
-- secrets of the project); until then it answers `email_off` and the coach sends the link themselves, as
-- before.
--
-- The rules:
--   * only the coach who made the invitation can have it emailed, only while it is still waiting, and only to
--     the address they gave with it
--   * an invitation is emailed at most three times, and not twice within twelve hours
--   * the send is counted before the email goes, so a failure can never send twice
--   * nothing but the server can claim a send

alter table public.coach_links
  add column emailed_at timestamptz,
  add column emailed_n  smallint not null default 0;

-- Claim one send of one invitation. Called by the `invite` server function with the service role.
create function public.coach_invite_email_claim(p_coach uuid, p_link uuid) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
begin
  select * into l from public.coach_links x where x.id = p_link and x.coach_id = p_coach for update;
  if l.id is null then raise exception 'not_found'; end if;
  if l.status <> 'invited' then raise exception 'not_waiting'; end if;
  if l.email is null then raise exception 'no_email'; end if;
  if l.emailed_n >= 3 then raise exception 'too_many'; end if;
  if l.emailed_at is not null and l.emailed_at > now() - interval '12 hours' then raise exception 'too_soon'; end if;
  update public.coach_links x set emailed_at = now(), emailed_n = x.emailed_n + 1 where x.id = l.id;
  return jsonb_build_object('email', l.email, 'code', l.code, 'coach_name', l.coach_name, 'client_name', l.client_name);
end;
$$;
revoke all on function public.coach_invite_email_claim(uuid, uuid) from public, anon, authenticated;
grant execute on function public.coach_invite_email_claim(uuid, uuid) to service_role;
