# Job Digger

A personal app that finds the career pages of companies you care about, checks them for
vacancies on a schedule and shows you what is new. It is built for anything from a few
dozen to 300+ companies. It runs [on your own computer](#running-locally) without
sign-in, or [online](#deploying-your-own-copy) on Vercel and Neon behind Google sign-in.

![The Jobs page in the light theme](.github/readme/jobs-light.png)

<details>
<summary>More screenshots: dark theme, Companies, palettes, phone</summary>

![The Jobs page in the dark theme](.github/readme/jobs-dark.png)
![The Companies page in the light theme](.github/readme/companies-light.png)
![The Companies page in the dark theme](.github/readme/companies-dark.png)
![Settings in the dark theme with System chosen: the light and the dark palettes side by side](.github/readme/settings-system.png)
<img src=".github/readme/jobs-phone.png" alt="The Jobs page on a 390 px phone screen" width="390">

</details>

The screenshots are made from the test fixtures: saved responses of real job boards
served by the local fake web server the E2E tests use.

## What it does

- **Add a company from one address.** Paste a site or a job board link, and the app
  fills in the name, the main site and the career page.
- **Find career pages.** Find pages follows links from the company site to an ATS,
  looks for career pages on the site itself and tries boards with the company's name.
  Every finding is read once before you save it.
- **Read 15 ATS platforms**: Greenhouse, Lever, Ashby, Workday, PeopleForce, Breezy HR,
  CleverStaff, Hurma, Personio, softgarden, Workable, BambooHR, Pinpoint, TalentAdore
  and SmartRecruiters. A company's own career page without an ATS can be read too, once you
  confirm which links on it are vacancies.
- **Check on a schedule.** Scheduled auto-checks (every 3-24 h), Check all and Retry go
  through one queue in PostgreSQL: at most 5 sources at once, at most 2 requests at a time
  to one site, with a 2 s pause, 3 attempts per request and respect for `429 Retry-After`.
  Check now on a card reads one company right away. If the app reads none of its pages yet,
  it looks for them first.
- **Keep track of vacancies.** Unread, Read, Favorites and All, with Undo. A vacancy that
  disappears from the site is removed, unless it is a favorite: then it stays, marked
  Closed.
- **Spot what needs attention.** Failed sources, pages nothing can read, the history of
  checks.
- **The rest:** CSV import and export, light and dark themes with four palettes each
  (light: Ink, Gruvbox, Catppuccin Latte, Solarized Light; dark: Ink, Gruvbox, Gruvbox
  Hard, Gruvbox Soft), English and Ukrainian, a phone layout, WCAG 2.2 AA checked by axe
  on every PR.

## Stack

Next.js 16 (App Router, TypeScript) · HeroUI v3 + Tailwind CSS v4 · PostgreSQL 18 +
Drizzle ORM · Cheerio · next-intl · Vitest and Playwright Test · GitHub Actions

The project is ESM (`"type": "module"`). Helper scripts run with plain `node`: Node 26
runs TypeScript without a bundler and reads `.env` through `--env-file`, so there is
neither `tsx` nor `dotenv` among the dependencies. Because of native TypeScript, imports
in such scripts carry the `.ts` extension (`allowImportingTsExtensions` in
`tsconfig.json`).

How the code is laid out - frontend and backend in one Next.js app, split by folder -
is described in [`CLAUDE.md`](CLAUDE.md#repository-layout) and in the README in each
folder of `src/`.

## Running locally

You need Node 26 (see [`.nvmrc`](.nvmrc)) and Docker Desktop.

```bash
git clone https://github.com/Odinokun/job-digger.git
cd job-digger
nvm use                 # Node 26 from .nvmrc
npm ci

cp .env.example .env    # then replace CHANGE_ME with a password of your own (in all four places)
docker compose up -d    # start PostgreSQL in the background
docker compose ps       # wait for the healthy status
npm run db:migrate      # apply the migrations
npm run db:seed         # create the system user
npm run db:seed:demo    # optional: demo companies to click around

npm run dev             # http://127.0.0.1:3000
```

`npm run dev` applies new migrations itself before the server starts (the `predev`
script, [npm docs](https://docs.npmjs.com/cli/v11/using-npm/scripts#npm-run-user-defined)),
so the development database never lags behind the code after a `git pull` or a branch
switch. If a migration fails, npm stops and the server does not start
([npm docs](https://docs.npmjs.com/cli/v11/using-npm/scripts#exiting)).

The server listens on `127.0.0.1` only and is not reachable from the network. The demo
companies point at real public career pages, so Check now and Check all on them send
requests to those sites.

Together with the server (`npm run dev` or `npm start`) the background loop of the
check queue starts: [`src/instrumentation.ts`](src/instrumentation.ts), which Next runs
once on server start, launches it. The loop looks into the database every 2 s, so
without a running database the log fills with queue errors. How it works:
[`src/server/queue/README.md`](src/server/queue/README.md#worker-loop). The auto-check
schedule starts there too (`AUTO_CHECK=off` turns it off):
[`src/server/checks/README.md`](src/server/checks/README.md#auto-check). On Vercel
neither loop starts ([`src/server/README.md`](src/server/README.md#background-loops)).

## Database

PostgreSQL 18 runs locally in a Docker container, the same major version as the online
database on Neon. The variables, with comments, are in [`.env.example`](.env.example);
`.env` itself never reaches git.

The integration tests use a separate database in the same container - it is created on
the first `npm run test:integration`, only `TEST_DATABASE_URL` in `.env` is needed
([details](src/server/db/testing/README.md)).

How the schema, migrations and seed work: [`src/server/db/README.md`](src/server/db/README.md).
Online, the Vercel production build applies the migrations to Neon
([Migrations on Neon](src/server/db/README.md#migrations-on-neon)).
The service is described in [`docker-compose.yml`](docker-compose.yml). The database
listens on `127.0.0.1:5432` and this machine only; if the port is taken by another
PostgreSQL, change it with `POSTGRES_PORT`. The data lives in the Docker volume `pgdata`
and survives re-creating the container.

| Command                      | What it does                                                        |
| ---------------------------- | ------------------------------------------------------------------- |
| `docker compose up -d`       | Start the database in the background                                |
| `docker compose ps`          | Container state: running, `healthy` yet                             |
| `docker compose logs -f db`  | Follow the database log (`Ctrl+C` to leave)                         |
| `docker compose stop`        | Stop the database; the container and the data stay                  |
| `docker compose start`       | Start the stopped database again                                    |
| `docker compose down`        | Stop and remove the container; **the data in the volume stays**     |
| `docker compose down -v`     | The same plus remove the volume: **all local data is gone**         |
| `npm run db:psql`            | Open psql inside the container (`\q` to leave)                      |
| `docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "..."'` | A one-off SQL query without entering psql |

Worth knowing:

- `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` apply **only on the first
  initialisation**, when there is no data volume yet
  ([image documentation](https://github.com/docker-library/docs/blob/master/postgres/README.md)).
  A password changed in `.env` later stays old in the database itself, and connections
  start failing. The only way to apply new credentials is `docker compose down -v` and a
  fresh start, that is losing the local data.
- Without `.env` or without a password in it, `docker compose up` fails at once with a
  message about the required variable - the database never starts with an empty password.
- `npm run db:psql` opens psql interactively but passes no extra arguments: everything
  after `--` goes to `sh`, not to `psql`. For one-off queries, use the full command from
  the table.

## Scripts

| Command                    | What it does                                               |
| -------------------------- | ---------------------------------------------------------- |
| `npm run dev`              | Dev server on `127.0.0.1:3000`                             |
| `npm run build`            | Production build                                           |
| `npm start`                | Run the production build on `127.0.0.1:3000`               |
| `npm test`                 | All tests: unit and integration                            |
| `npm run test:unit`        | Unit tests only (no database)                              |
| `npm run test:integration` | Tests with a real database only                            |
| `npm run test:watch`       | Tests in watch mode while working                          |
| `npm run test:e2e`         | E2E in Playwright: the server starts by itself             |
| `npm run test:e2e:pending` | Only the red scenario of the current stage (`@pending` tag) |
| `npm run test:e2e:ui`      | The same E2E in UI mode - steps, DOM and requests visible  |
| `npm run lint`             | ESLint: Next.js, React, TypeScript and Tailwind rules      |
| `npm run typecheck`        | Next route types + `tsc --noEmit`, without a build         |
| `npm run format`           | Prettier: format the files                                 |
| `npm run format:check`     | Prettier: check only, no changes - for CI                  |
| `npm run db:generate`      | Generate a migration from changes in the Drizzle schema    |
| `npm run db:migrate`       | Apply new migrations to the database                       |
| `npm run db:seed`          | Create the system user (safe to repeat)                    |
| `npm run db:seed:demo`     | Add demo companies for manual testing (local only)         |
| `npm run db:check`         | Check the database connection and show its version         |
| `npm run db:check:neon`    | The same for Neon, from `.env.neon` ([db README](src/server/db/README.md#neon)) |
| `npm run db:psql`          | psql in the database container (the database must be up)   |
| `npm run db:backup:neon`   | Back up Neon to `BACKUP_DIR` now ([db README](src/server/db/README.md#backups-of-neon)) |
| `npm run backup:on`        | Back up Neon once a day through macOS `launchd`            |
| `npm run backup:off`       | Turn the daily Neon backup off                             |

## Tests

Three levels, and **tests never reach real websites**:

- **Unit** (Vitest, `*.test.ts`) - pure logic: parsers, address normalization, the
  vacancy lifecycle, SSRF protection, CSV, the polling schedule.
- **Integration** (Vitest + PostgreSQL, `*.integration.test.ts`) - the queue, conditional
  deletes, concurrent changes, on a separate test database.
- **E2E** (Playwright Test, `e2e/*.spec.ts`) - a handful of key scenarios in Chromium,
  against a production build, a separate database and a fake web server.

Every parser has a real response from its platform saved to a file, and a local fake web
server serves these responses instead of the real sites: the HTTP client sends every
request there in test mode, and SSRF protection lets only that address through. The
saved responses and the address scheme:
[`src/server/http/testing/README.md`](src/server/http/testing/README.md).

Logic is written test-first; `src/readme-coverage.test.ts` also checks that every code
file in `src/` is mentioned in the README next to it.

### E2E tests

Before the first run after cloning, Playwright needs a browser:

```bash
npx playwright install chromium
```

It goes to the system cache (~290 MB), not to the repository. Only Chromium: the app is
personal, cross-browser support is not a goal.

After that `npm run test:e2e` is enough. There is no need to start the app beforehand
or to stop a running `npm run dev`: E2E work next to it.

- **Their own server.** Playwright builds the app (`npm run build`) and starts the
  production build on `127.0.0.1:3001`. Not a dev server, because a second `next dev`
  next to yours does not start: in Next 16 a lockfile keeps two `next dev` from working
  in one project, while `next build` writes to a separate folder. The server on 3001 is
  never reused: if the port is taken, the run fails, because it is unknown which
  database that server works with.
- **Their own database.** The scenarios add and delete companies, so they work with
  `E2E_DATABASE_URL`, not the development database. Before the run `e2e/global-setup.ts`
  creates it if needed, runs the migrations, clears the tables and creates the system
  user. The scenarios run one at a time (`workers: 1`): parallel copies would see each
  other's data.
- **The fake web server** on `127.0.0.1:4010` serves the saved platform responses
  (`src/server/http/testing/serve-fake-web.ts`); Playwright passes `FAKE_WEB_ORIGIN` to
  the app.

The scenarios cover adding, editing and deleting a company, a Greenhouse board turning
into unread vacancies, Check all and its summary, Find pages, Check now that finds a page
for a company without one, CSV there and back, a check started in another tab, an own page
read by a recipe and the recipe changed in Edit, search, theme switching, the phone layout
and accessibility.

**The red scenario of a stage.** The scenario that defines a stage as done is written at
its start and stays red until the end, so it carries the `@pending` tag.
`playwright.config.ts` has two projects on one browser: `chromium` (run by
`npm run test:e2e` and CI) skips `@pending`, while `pending` (`npm run test:e2e:pending`)
runs only it and shows the step where it fails. Between stages the command ends with
"No tests found". There is deliberately no `--pass-with-no-tests`: with it a forgotten tag
on a new scenario would silently give a green run.

## CI

GitHub Actions runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) on every pull
request and every push to `main`. A new commit to a branch cancels its previous
unfinished run.

| Job              | What it runs                                                                         |
| ---------------- | ------------------------------------------------------------------------------------ |
| `Lint and types` | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm audit --audit-level=high` ([why high](#npm-audit)) |
| `Tests`          | `npm run test:unit`, `npm run test:integration`, `npm run test:e2e` (Playwright builds the app itself) |

- **The Node version** comes from [`.nvmrc`](.nvmrc) - one version locally and on CI.
- **Actions are pinned to a full commit SHA**, not a tag like `@v7`: a tag can be moved
  to other code if someone gets access to the action's repository, a SHA cannot be forged
  ([GitHub, secure use](https://docs.github.com/en/actions/reference/security/secure-use)).
  A version comment sits next to the SHA (`# v7.0.1`), and
  [Dependabot](.github/dependabot.yml) updates both once a week with a `ci: ...` PR.
- **The database on CI** is a PostgreSQL service container next to the job, the same
  `postgres:18` image as in [`docker-compose.yml`](docker-compose.yml). The connection
  strings are set right in the workflow: the container lives only for the run and is
  reachable only from its machine, so these credentials do not belong in GitHub
  Secrets. The password is `${{ github.run_id }}`, so the file has no string that looks
  like a real password and would trigger a secret scanner.
- **Playwright browsers are not cached**, as the
  [Playwright documentation](https://playwright.dev/docs/ci) advises: restoring the cache
  takes about as long as downloading.
- **When E2E fail**, the run gets a `playwright-report` artifact - an HTML report with the
  trace of the failed scenario, kept for 7 days.
- **Required checks:** the `main` ruleset requires `Lint and types` and `Tests` to pass
  before a merge, and forbids force pushes and deleting `main`. Third-party checks such
  as the GitGuardian secret scanner are left optional: they may go red because of a
  branch's history, which squash merge does not bring into `main`.

To reproduce a CI run locally:

```bash
npm run format:check && npm run lint && npm run typecheck && npm audit --audit-level=high
npm test
CI=1 npm run test:e2e
```

### Schedule

[`.github/workflows/schedule.yml`](.github/workflows/schedule.yml) calls the online app's
`POST /api/schedule` once an hour, at minute 17 UTC
([`src/server/checks/README.md`](src/server/checks/README.md#schedule-call)). Vercel Cron
is not used: on Hobby it runs once a day at most
([docs](https://vercel.com/docs/cron-jobs/usage-and-pricing)).

- **Setup** (after the first deploy): in the repository settings, Secrets and
  variables → Actions, the variable `SCHEDULE_URL` holds the production origin without a
  trailing slash (`https://jobs.example.com`), and the secret `SCHEDULE_SECRET` holds the
  same value as in Vercel. Without `SCHEDULE_URL` the run is skipped, not failed.
- **Check by hand:** Actions → Schedule → Run workflow. A green run means the handler
  answered 200; 401 means the secrets differ, 404 that `SCHEDULE_SECRET` is not set in
  Vercel.
- **Runs come late or not at all** under load, especially at the start of an hour
  ([GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)).
  A missed call is harmless: the next one sees that a check is due.
- **GitHub turns the schedule off after 60 days** without activity in a public
  repository, and the checks stop quietly. In a fork it is off from the start
  ([GitHub](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)).
  To turn it on: Actions → Schedule → Enable workflow.
- **Failure emails** go to whoever last changed the `cron` line.

## Vercel

The online version has run on Vercel's Hobby plan since 12.12.2026 (task 7.08), behind
Google sign-in for the author only. Its settings live in [`vercel.json`](vercel.json)
and here.

- **Only `main` is deployed.** `git.deploymentEnabled` turns automatic deployments off for
  every other branch: `"**"` and not `"*"`, because in minimatch `*` does not match the `/`
  in `feat/...`; `main` stays on, since one matching `true` rule is enough
  ([docs](https://vercel.com/docs/project-configuration/git-configuration)). There are no
  preview deployments (task 7.15): a pull request is checked by [CI](#ci) and by hand
  locally, a preview with unmerged code would otherwise need its own database, and every
  build spends the Hobby limits the account shares with another site.
- **Functions run in Frankfurt** (`"regions": ["fra1"]`), next to the Neon database
  (`aws-eu-central-1`). Without it new projects run in Washington, D.C. (`iad1`), and
  every query would cross the Atlantic. Hobby allows a single region, and `vercel.json`
  overrides the region in the project settings
  ([docs](https://vercel.com/docs/functions/configuring-functions/region)).
- **Monthly limits.** Hobby includes 4 hours of active CPU and 360 GB-hours of memory a
  month. Over that Vercel pauses the deployments, in most cases until 30 days have passed
  ([docs](https://vercel.com/docs/functions/usage-and-pricing)). The 36 checks of
  13-22.12.2026, almost all of them with 190-198 sources, ran for 55 minutes in total. At
  that pace a month of checks takes under 3 hours of CPU even if it were busy all the time,
  and about 6 GB-hours of memory (task 7.05). The real numbers are on the Usage page of the
  Vercel dashboard. How a single check fits in one function:
  [queue README](src/server/queue/README.md#draining-on-vercel).
- **The build command** applies the migrations before `next build`
  ([Migrations on Neon](src/server/db/README.md#migrations-on-neon), task 7.14).
- **Every environment variable is set for Production only** (the list is
  [below](#deploying-your-own-copy)). With no preview deployments nothing else needs them,
  and a deployment made some other way (the Vercel CLI) gets no access to the production
  database or the secrets.
- **Sign-in through Google** works on Vercel only, for the emails in
  `AUTH_ALLOWED_EMAILS` (task 7.07, [`src/server/auth/README.md`](src/server/auth/README.md)).
  Every page and API route asks for a session first: [`src/proxy.ts`](src/proxy.ts) sends
  a visitor without the session cookie to `/sign-in`. The Google client is a "Web
  application" OAuth client in Google Cloud with the authorized redirect URI
  `https://<production domain>/auth/google/callback`
  ([Google docs](https://developers.google.com/identity/openid-connect/openid-connect));
  its ID and secret go into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. A change to
  the allow-list, like any variable, takes effect only after a redeploy
  ([docs](https://vercel.com/docs/environment-variables)).

### Deploying your own copy

The author's copy fits the free plans of Vercel and Neon. Keep to this order: Google
needs the production domain, and Vercel gives one only after the import.

1. **GitHub:** fork the repository.
2. **Neon:** create a project with Postgres 18 in AWS Europe (Frankfurt), next to the
   functions. The region cannot be changed later
   ([docs](https://neon.com/docs/introduction/regions)); if you pick another one, change
   `regions` in [`vercel.json`](vercel.json) as well. Connect shows the pooled connection
   string, and the direct one once "Connection pooling" is off. In both, replace
   `sslmode=require` with `sslmode=verify-full`
   ([why, and what each string is for](src/server/db/README.md#neon)).
3. **Vercel:** import the fork as a new project. Before Deploy, add these variables for
   the Production environment only:

   | Variable                 | Value                                               |
   | ------------------------ | --------------------------------------------------- |
   | `DATABASE_URL`           | The pooled Neon string                              |
   | `MIGRATION_DATABASE_URL` | The direct Neon string                              |
   | `SCHEDULE_SECRET`        | The output of `openssl rand -hex 32`                |
   | `AUTH_ALLOWED_EMAILS`    | The Google emails that may sign in, comma-separated |

   The first build applies the migrations and then fails, because the Google keys are not
   there yet ([why](src/server/auth/README.md#settings)). That is expected: the domain
   does not answer until a build succeeds.
4. **Google Cloud:** create the OAuth client described above, with the domain from
   Settings → Domains in Vercel. Copy the client secret at once: Google shows it in full
   only when the client is created
   ([docs](https://support.google.com/cloud/answer/15549257)).
5. **Vercel:** add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, also for Production
   only, and redeploy
   ([docs](https://vercel.com/docs/deployments/managing-deployments)). This build goes
   live.
6. **The schedule:** set it up in the fork as in [Schedule](#schedule), and turn the
   workflow on.
7. **Check:** sign in with an email from the list, add a company and press Check now. The
   first sign-in creates your user, so there is nothing to seed.

Neon's Free plan restores only the last 6 hours, so set up
[backups](src/server/db/README.md#backups-of-neon) as well.

Not checked live: the migrations on an empty Neon database, because the author's already
had its data on the first deploy. CI runs them on an empty PostgreSQL 18.

## Dependencies

### Dependency install scripts

Some packages run scripts on install: `esbuild` links a platform binary, `@swc/core` and
`@parcel/watcher` pick a prebuilt for the system, `fsevents` has a `binding.gyp`. npm 11
asks to review such scripts, and the approved packages are listed with their versions in
the `allowScripts` field of `package.json` - so `npm install` and `npm ci` pass without
warnings.

The field is advisory for now: the
[npm documentation](https://docs.npmjs.com/cli/v11/commands/npm-approve-scripts) says
plainly that install scripts run even without approval. So the warning never meant
breakage - it meant unreviewed code. When one of these packages updates, or a new one
with its own install script appears, the warning comes back on purpose: new code is
worth a look before it is allowed to run during install.

| Command                             | What it does                                         |
| ----------------------------------- | ---------------------------------------------------- |
| `npm install-scripts ls`            | shows whose install scripts are not reviewed yet     |
| `npm install-scripts approve --all` | approves all and writes the versions to `package.json` |
| `npm install-scripts deny <pkg>`    | explicitly denies a package                          |
| `npm install-scripts prune`         | removes entries for packages no longer in the tree   |

Two places where npm behaves unexpectedly: `--dry-run` on these commands still changes
`package.json` (npm 11.20), and `npm install-scripts ls` sees less than `npm ci` -
`fsevents` shows up only on a fresh install.

### npm audit

CI runs `npm audit --audit-level=high`: a new high or critical vulnerability turns the PR
red, while moderate ones are only visible in the log.

**`parse5` is forced to 8.1.1** through `overrides` in `package.json`
([npm docs](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#overrides)).
`cheerio` 1.2.0, the newest on 22.12.2026, asks for `parse5 ^7.3.0`, and every 7.x has a
high advisory: two low surrogates in a row crash the parser
([GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84)). A page cannot
cause that crash here, because the HTTP client decodes every response as UTF-8. But 8.1.1
[also fixes slow parsing](https://github.com/inikulin/parse5/releases/tag/v8.1.1), and any
page can cause that: 200 KB of nested `<div>` blocked the process for 9.2 s on 7.3.0 and
takes 0.6 s on 8.1.1. Remove the override once `cheerio` itself depends on `parse5` 8.1.1
or newer.

**`domutils` is replaced by the local package `vendor/domutils`**: a `file:` dependency plus
`$domutils` in `overrides`. Every 3.x has two high advisories: `removeSubsets()`, which
`cheerio` calls for `.find()`
([GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf)), and `getFeed()`,
which nothing here uses
([GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr)). The fixes are
only in 4.1.0 and newer, and `cheerio-select` 2.1.0 does not run on 4.x: it calls `isTag`,
which 4.x no longer exports. The local package re-exports `domutils` 4.1.2 and adds the
removed functions back from `domhandler`. It also fixes slow searches that any page can
cause ([GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w)): 780 KB of
nested `<div>` blocked the process for 8.4 s on 3.2.2 and takes 0.1 s now.

A `file:` path straight in `overrides` does not work: npm 11.20 looks for it next to each
package that needs `domutils`, not in the root. Remove the folder, the dependency and the
override once `cheerio` and `cheerio-select` depend on `domutils` 4.1 or newer. On 22.12.2026
both already had it in `main`, without a release yet
([cheerio-select 1305](https://github.com/cheeriojs/cheerio-select/issues/1305)).

**An accepted risk: css-what in the cheerio chain**, moderate
([GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4),
[GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942),
[GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff)). All three need a
CSS selector from an untrusted source, and every selector in this app is written in its
code.

**An accepted risk: esbuild 0.18 in the drizzle-kit chain** -
[GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99), moderate. The
chain: `drizzle-kit` → `@esbuild-kit/esm-loader` → `@esbuild-kit/core-utils` →
`esbuild@0.18.20`. The advisory concerns only esbuild's dev server (the `serve` mode): it
answers with `Access-Control-Allow-Origin: *`, and a third-party site can read the built
files. `@esbuild-kit/core-utils` calls only `transform` and `transformSync` - a one-off
code transformation, no server is started, so we never run the vulnerable code (checked
21.11.2026 on drizzle-kit 0.31.11).

What we do not do:

- `npm audit fix --force` - it would roll drizzle-kit back to 0.18.1 and cheerio to
  0.22.0, which is worse than the problem itself;
- `overrides` to a newer esbuild - there is no gain, and `@esbuild-kit` is written for the
  0.18 API and may break.

Revisit the decision when drizzle-kit drops `@esbuild-kit/esm-loader` (the package is
deprecated in favour of `tsx`, which drizzle-kit already has).

## Accessibility

The goal is [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA: all level A and AA criteria
([what the levels mean](https://www.w3.org/WAI/WCAG22/Understanding/conformance)). How it is checked:

- **Automatically on every PR** - `e2e/accessibility.spec.ts`:
  [axe](https://playwright.dev/docs/accessibility-testing) (`@axe-core/playwright`) scans
  every page and the Add company modal in the light and dark themes by the WCAG 2.x A/AA
  tags, plus the `heading-order` rule (headings without skipping a level; a best practice
  in axe). A violation fails E2E.
- **Lighthouse** (26.11.2026, the Accessibility category): 98 on Companies because of
  `heading-order`, no remarks on the other pages. After a hidden `h2` was added above the
  company list, this rule passes in the axe scan too.
- **By hand** - the keyboard (Tab order, visible focus, focus returning from modals and
  menus), reflow at 320 px and 200% zoom, scenarios with VoiceOver. Automation catches
  only part of the problems, so the manual check stays.

Rules for the code and the colour decisions: [src/app/README.md](src/app/README.md#accessibility);
the audit history: [tasks/accessibility-audit.md](tasks/accessibility-audit.md).

## Localization

The UI is in English and Ukrainian; the language is picked in Settings. Translations live
in [`messages/en.json`](messages/en.json) and [`messages/uk.json`](messages/uk.json); their
key sets are the same, which the test [`src/i18n/messages.test.ts`](src/i18n/messages.test.ts)
checks. Language codes are BCP 47 subtags: `uk` is the Ukrainian language (not a country;
the country would be `UA`). Data from websites - vacancy and company names, locations - is
never translated.

The language **does not live in the URL**: next-intl runs without i18n routing, because the
language is a personal setting. The locale is read from the `locale` cookie in
[`src/i18n/request.ts`](src/i18n/request.ts); an unknown value is dropped, and the fallback
is English. The list of languages: [`src/i18n/config.ts`](src/i18n/config.ts).

Dates are shown in the browser's time zone, which the browser writes into the
`time-zone` cookie: online the server runs in UTC. The value is checked in
[`src/i18n/config.ts`](src/i18n/config.ts) (test [`src/i18n/config.test.ts`](src/i18n/config.test.ts)).
Details: [`src/app/README.md`](src/app/README.md), "Time zone of the discovery date".

A consequence of reading a cookie: every page renders on each request (`npm run build`
marks them `ƒ Dynamic`). For an app that shows data from a database this is no loss.

## How it is built

The project is developed in small steps with [Claude Code](https://code.claude.com) as an
AI coding agent, and the author reviews every change:

- **Tasks** live in [`tasks/`](tasks/README.md): one table with every task and its status,
  and a file per task with its description and steps. The work went in stages: the
  foundation, companies, parsing and vacancies, the queue and checks, career page search,
  automation and Settings. Stage 7 moved the app to Vercel with Neon and Google
  sign-in (December 2026).
- **One task is one branch and one pull request.** Commits and PR titles follow
  Conventional Commits; the agent commits step by step and opens the PR, the author
  reviews it, checks it by hand and squash-merges it.
- **Logic is test-first**, and each stage started with a red E2E scenario as its
  definition of done.
- **The rules for the agent** - process, language, tests, security, Git - are in
  [`CLAUDE.md`](CLAUDE.md); hooks and skills are in [`.claude/`](.claude/README.md).

The old task files and early pull requests are in Ukrainian, the author's working
language; everything in the code and the documentation is in English.

## License

The project's code is [MIT](LICENSE). Not under MIT: the agent skills in `.agents/skills/`
(third-party code with its own licenses, details in [.claude/README.md](.claude/README.md#skills))
and the saved website responses in `src/server/http/testing/responses/` (copies of public
pages for tests only,
[src/server/http/testing/README.md](src/server/http/testing/README.md#saved-responses)).

## Documentation

- [Tasks and stages](tasks/README.md) - what is done, what is next.
- [Screens](src/app/README.md#screens-what-they-show-and-what-is-left-out) - what each page
  shows and what it deliberately leaves out.
- [Development rules](CLAUDE.md) - process, language, tests, Git and tasks.
- The README in each folder of `src/` - the details of that part of the code.
