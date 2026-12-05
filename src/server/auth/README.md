# src/server/auth - sign-in

Sign-in through Google with an allow-list of emails. Only online (Vercel): locally
the server listens on 127.0.0.1 only, and the app runs as the system user
([`db/system-user.ts`](../db/system-user.ts)). Decisions and the libraries
considered: task [7.07](../../../tasks/7.07-google-auth-allowlist.md).

## Settings

`auth-config.ts` (test: `auth-config.test.ts`) reads the settings from ENV on every
request:

- `readAuthConfig` returns null outside Vercel: sign-in is off. Vercel sets `VERCEL=1`
  at runtime ([docs](https://vercel.com/docs/environment-variables/system-environment-variables)),
  the same signal that turns the background loops off ([`../README.md`](../README.md#background-loops)).
- On Vercel `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `AUTH_ALLOWED_EMAILS` are
  required. A missing one throws, so a request is never let through unprotected.
- `AUTH_ALLOWED_EMAILS` is a comma-separated list, case is ignored. An entry that is
  not an email throws, and the error does not echo the list.
- `isAllowedEmail` checks an email against the list.

## Sessions

`sessions.ts` (test: `sessions.integration.test.ts`) keeps sessions in the `sessions`
table ([`db/README.md`](../db/README.md)), one row per signed-in browser:

- `signIn` creates the user on the first sign-in (the email in lower case) and a
  session for 30 days (`SESSION_TTL_MS`). There is no sliding expiry: after 30 days
  Google is asked again. The user's expired sessions are removed at the same time.
- The token is 32 random bytes and lives only in the cookie. The table keeps its
  SHA-256, so a leaked copy of the table gives no working cookie.
- `findSessionUser` runs on every request: it returns the user only for a live session
  whose email is still on the allow-list. An email removed from `AUTH_ALLOWED_EMAILS`
  loses access on the next request, even with a valid cookie.
- `signOut` removes only this browser's session.
