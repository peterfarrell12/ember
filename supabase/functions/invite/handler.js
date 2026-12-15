// The `invite` server function: email a coach's invitation to the address the coach gave with it (coach
// onboarding round 2, owner's approval 3 December 2026).
//
// It sends one kind of email, in fixed words, with the coach's name and the invitation's link and code. It
// sends nothing else to anyone: no client's data, no marketing, nothing a coach typed beyond their name and
// the client's first name. The database decides whether a send is allowed and counts it before the email
// goes (coach_invite_email_claim): the coach's own invitation, still waiting, at most three times, never
// twice in twelve hours.
//
// The sender is the owner's to set up: until the email service's key and EMAIL_FROM are in (the adapter,
// ../_shared/mail.js, says so) this answers `email_off` and the app tells the coach to send the link
// themselves, as before. It goes at once, not through the queue, because the coach is waiting for the answer.

const WHY = {
  not_found: [404, "That invitation is not yours, or it is gone."],
  not_waiting: [409, "That invitation has already been used or cancelled."],
  no_email: [400, "That invitation has no email address."],
  too_many: [429, "That invitation has been emailed three times. Send them the link yourself."],
  too_soon: [429, "That invitation was emailed in the last twelve hours."],
};
const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** a name as it may appear in a subject line or a sentence: one line, no markup, not too long */
export const nameOf = (s, max = 40) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/**
 * The email itself: a subject, plain text and HTML.
 * @param {{ coach_name: string, client_name?: string, code: string }} inv
 * @param {string} appUrl the web app's address, with no trailing slash
 */
export function inviteEmail(inv, appUrl) {
  const coach = nameOf(inv.coach_name) || "Your coach",
    first = nameOf(inv.client_name).split(" ")[0],
    code = String(inv.code || "").replace(/[^A-Z0-9]/g, ""),
    link = appUrl.replace(/\/+$/, "") + "/#coach=" + code,
    hello = first ? "Hi " + first + "," : "Hello,",
    lines = [
      hello,
      coach + " has invited you to work with them on Ember Train, the app they coach with.",
      "Open this link to accept. You make a free account, then choose what " + coach + " can see. They see nothing until you accept.",
      link,
      "Or open Ember Train and enter this code: " + code,
      "If you were not expecting this, ignore this email and nothing happens.",
      "Ember Train · hello@embertrain.com",
    ];
  return {
    subject: coach + " invited you to Ember Train",
    text: lines.join("\n\n"),
    html: `<!doctype html><html><body style="margin:0;background:#f4f1ea;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#17231d"><div style="max-width:480px;margin:0 auto;padding:32px 20px"><div style="font-weight:700;font-size:18px;margin-bottom:24px">Ember Train</div><div style="background:#ffffff;border-radius:16px;padding:24px"><p style="margin:0 0 12px;font-size:15px;line-height:1.5">${esc(hello)}</p><p style="margin:0 0 12px;font-size:15px;line-height:1.5"><b>${esc(coach)}</b> has invited you to work with them on Ember Train, the app they coach with.</p><p style="margin:0 0 20px;font-size:15px;line-height:1.5">You make a free account, then choose what ${esc(coach)} can see. They see nothing until you accept.</p><p style="margin:0 0 20px"><a href="${esc(link)}" style="display:inline-block;background:#c2410c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:12px">Accept the invitation</a></p><p style="margin:0;font-size:13px;line-height:1.5;color:#55635b">Or open Ember Train and enter this code: <b style="letter-spacing:1px">${esc(code)}</b></p></div><p style="margin:20px 4px 0;font-size:12px;line-height:1.5;color:#55635b">If you were not expecting this, ignore this email and nothing happens.<br>Ember Train · hello@embertrain.com</p></div></body></html>`,
  };
}

const out = (status, body) => ({ status, body });
const fail = (status, code, message) => out(status, { error: { code, message } });

/**
 * @param {{
 *   whoIs: (token: string) => Promise<{ id: string } | null>,
 *   claim: (coachId: string, linkId: string) => Promise<{ email: string, code: string, coach_name: string, client_name?: string }>,
 *   send: (mail: { to: string, subject: string, text: string, html: string }) => Promise<void>,
 *   on: boolean,
 *   appUrl: string,
 * }} deps
 */
export function createHandler(deps) {
  return async function handle({ token, body }) {
    const user = token ? await deps.whoIs(token) : null;
    if (!user) return fail(401, "not_signed_in", "Sign in first.");
    const link = body && typeof body.link === "string" ? body.link : "";
    if (!/^[0-9a-f-]{36}$/.test(link)) return fail(400, "bad_request", "Which invitation?");
    if (!deps.on || !deps.appUrl) return fail(503, "email_off", "Ember cannot send email yet.");
    let inv;
    try {
      inv = await deps.claim(user.id, link);
    } catch (e) {
      const k = Object.keys(WHY).find((w) => String((e && e.message) || "").includes(w));
      return k ? fail(WHY[k][0], k, WHY[k][1]) : fail(500, "failed", "That did not work. Try again.");
    }
    try {
      await deps.send({ to: inv.email, ...inviteEmail(inv, deps.appUrl) });
    } catch (e) {
      // the send was counted before it went: say it failed, and never try again by itself
      return fail(502, "send_failed", "The email could not be sent. Send them the link yourself.");
    }
    return out(200, { sent: true });
  };
}
