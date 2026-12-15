# Ember Train's account emails

The four emails Supabase Auth sends (confirm an email, a sign-in link, a password reset, a change of email),
in Ember Train's own look and words. `config.toml` uses them for the local stack.

The live project does not read this folder by itself. Once the owner has chosen an email sender and set it
under Authentication, Emails, SMTP Settings in the Supabase dashboard, paste each file into the template of
the same name there (Authentication, Emails, Templates), with these subjects:

| Template | Subject |
|---|---|
| Confirm signup (`confirmation.html`) | Confirm your email for Ember Train |
| Magic Link (`magic_link.html`) | Your Ember Train sign-in link |
| Reset Password (`recovery.html`) | Reset your Ember Train password |
| Change Email Address (`email_change.html`) | Confirm your new email for Ember Train |

The wording is a draft for the owner to check. No address, key or password belongs in these files.

The invitation a coach's client gets is not one of these: the `invite` server function writes it
(`supabase/functions/invite/handler.js`) and sends it through Ember's email adapter
(`supabase/functions/_shared/mail.js`), as the `mail` function sends everything else.

The owner chose Resend (15 December 2026). So that account emails share the account stream's standing, set
Resend's SMTP details (from its dashboard) under SMTP Settings, with the sender on the same domain as
`EMAIL_FROM`.
