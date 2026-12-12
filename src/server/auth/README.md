# src/server/auth - sign-in

Sign-in through Google with an allow-list of emails. Only online (Vercel): locally
the server listens on 127.0.0.1 only, and the app runs as the system user
([`db/system-user.ts`](../db/system-user.ts)). Decisions and the libraries
considered: task [7.07](../../../tasks/7.07-google-auth-allowlist.md).

## Settings

`auth-config.ts` (test: `auth-config.test.ts`) reads the settings from ENV on every
request:

- `isSignInOn` is true only on Vercel; `readAuthConfig` returns null outside it. Vercel sets `VERCEL=1`
  at runtime ([docs](https://vercel.com/docs/environment-variables/system-environment-variables)),
  the same signal that turns the background loops off ([`../README.md`](../README.md#background-loops)).
- On Vercel `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `AUTH_ALLOWED_EMAILS` are
  required, and so is Vercel's own `VERCEL_PROJECT_PRODUCTION_URL`. A missing one throws, so a request is never let through unprotected.
  The build throws too: Vercel sets `VERCEL=1` during the build as well, and prerendering
  `/_not-found` renders the layout, which reads the settings (`app/viewer.ts`). A
  production build without the Google keys stops, so they go into Vercel before the
  first successful deploy (seen on 12.12.2026, task
  [7.08](../../../tasks/7.08-first-vercel-deploy.md)).
- `AUTH_ALLOWED_EMAILS` is a comma-separated list, case is ignored. An entry that is
  not an email throws, and the error does not echo the list.
- `isAllowedEmail` checks an email against the list.
- `origin` is `https://` plus `VERCEL_PROJECT_PRODUCTION_URL`, the shortest production
  custom domain, or the `vercel.app` one without a custom domain
  ([docs](https://vercel.com/docs/environment-variables/system-environment-variables)).
  The Google redirect and the redirects after sign-in use it, not the request's host:
  locally `next dev` reported `localhost` for a request to `127.0.0.1`, so the request
  URL is not a reliable source for an address Google compares exactly.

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
  loses access on the first request after the redeploy that brings the new list (Vercel
  applies a changed variable to new deployments only,
  [docs](https://vercel.com/docs/environment-variables)), even with a valid cookie.
- `signOut` removes only this browser's session.

## Google

`google.ts` (test: `google.test.ts`) uses
[`oauth4webapi`](https://github.com/panva/oauth4webapi), a certified OpenID Connect
client with no dependencies, for the authorization code flow:

- `startGoogleSignIn` builds the Google URL with PKCE (`S256`), `state` and `nonce`,
  scope `openid email`. The three random values go into a short-lived cookie until the
  callback.
- `finishGoogleSignIn` checks the callback (`state`, an error such as a cancelled
  sign-in), exchanges the code with the client secret and returns the email in lower
  case. It throws unless the email is verified (`email_verified`; a boolean by the
  spec, the string `"true"` in Google's docs sample, so both are accepted).
- Google's endpoints come from its
  [discovery document](https://accounts.google.com/.well-known/openid-configuration)
  and are fixed in the code: a sign-in makes one request to Google, the code exchange.
- The ID token's signature is not checked. It comes straight from Google's token
  endpoint over HTTPS, and Google allows skipping the check in that case
  ([docs](https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo)).
  `oauth4webapi` checks `iss`, `aud`, `exp` and `nonce`.
- The allow-list is checked by the caller, not here.

## Routes and cookies

`sign-in-routes.ts` (test: `sign-in-routes.test.ts`) holds both sign-in routes as plain
functions of a `Request`; the route files in
[`app/auth/google`](../../app/auth/google) only pass in ENV, the database and Google.
Both answer 404 where sign-in is off.

- `GET /auth/google` (`handleGoogleStart`) sends the browser to Google and keeps the
  PKCE verifier, `state` and `nonce` in the `__Host-jd-sign-in` cookie for 10 minutes.
- `GET /auth/google/callback` (`handleGoogleCallback`) takes that cookie, finishes the
  sign-in with Google, checks the email against the allow-list, creates the session and
  sends the browser to `/`. On failure it sends it to `/sign-in?error=failed`, an email
  that is not on the list to `/sign-in?error=denied`. The pending cookie is cleared in
  every case.
- These are GET routes without the origin check of the other API routes: Google's
  redirect comes from another site. `state` plays that role: the callback finishes only
  the sign-in this browser started.
- The session cookie `__Host-jd-session` holds the token until the session's expiry.
  Both cookies are `HttpOnly`, `Secure`, `SameSite=Lax` (Google's redirect back is a
  top-level GET, which `Lax` lets through) and have the `__Host-` prefix: the browser
  accepts them only from this host over HTTPS, without `Domain`
  ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#cookie_prefixes)).
- The redirect address is the production origin ("Settings") plus
  `/auth/google/callback`, the address registered for the Google client.
- The failure log has the error message only, no codes or tokens.

## Proxy

[`src/proxy.ts`](../../proxy.ts) runs before every page and API route on Vercel. The
decision is `proxyDecision` in `proxy-rules.ts` (test: `proxy-rules.test.ts`):

- Without the session cookie a page goes to `/sign-in` and an API route gets 401.
- Open without a session: `/sign-in`, both sign-in routes, and `/api/schedule` and
  `/api/queue`, which a secret protects.
- The proxy only looks for the cookie and never reads the database: Next calls it on
  every request, prefetches included, and calls it an optimistic check that is not
  enough on its own ([guide](https://nextjs.org/docs/app/guides/authentication#optimistic-checks-with-proxy-optional),
  also in `node_modules/next/dist/docs/01-app/02-guides/authentication.md`). The real
  check is `getViewer` / `getCurrentUser` next to the data
  ([`app/README.md`](../../app/README.md#sign-in-vercel-only)).
- Static files and the app icons are outside the matcher: the sign-in page needs its
  CSS and scripts before there is a session.
- Locally (`isSignInOn` false) it lets everything through.
