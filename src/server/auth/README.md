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
