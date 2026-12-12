# src/server/db - the database

The schema, the connection and helper scripts. The data model is the schema itself
(`schema.ts`) plus the decisions below. How to start the local database and a cheat sheet
of Docker commands: [the root README](../../../README.md#database).

## Files

| File                  | Contents                                                          |
| --------------------- | ----------------------------------------------------------------- |
| `schema.ts`           | Tables as code - the source of truth about the database structure |
| `client.ts`           | `getDb()` - the connection pool and the single point of access to the database |
| `client.test.ts`      | One pool per process, in production too; on Vercel it goes to `attachDatabasePool` |
| `system-user.ts`      | `seedSystemUser(db)` creates, `getSystemUser(db)` only reads, `renameSystemUser(db, email)` hands the data to the author online |
| `rename-system-user.ts` | The rename runner on Neon (`npm run db:rename-system-user:neon`, [The system user online](#the-system-user-online)) |
| `seed.ts`             | The initial data runner (`npm run db:seed`)                       |
| `demo-companies.ts`   | `seedDemoCompanies(db, userId)` - a set of companies for manual testing |
| `seed-demo.ts`        | The demo company runner (`npm run db:seed:demo`)                  |
| `time.ts`             | `dbTimeText` - the database time with microseconds for cursors and boundaries, `DB_TIME_PATTERN` |
| `neon.ts` | The direct Neon string for libpq and the `docker run` arguments for `pg_dump` / `pg_restore` against Neon ([Moving the data to Neon](#moving-the-data-to-neon)) |
| `neon.test.ts` | The pooled string is refused and never echoed, the certificate is checked, the URL stays off the command line |
| `move-to-neon.ts` | The one-off move of the working database to Neon (`npm run db:move-to-neon`) |
| `neon-move-plan.ts` | What the move counts and compares, and its refusal of a Neon database that is not empty |
| `neon-move-plan.test.ts`, `neon-move-plan.integration.test.ts` | Every schema table is counted, mismatches are named; the queries run on a real database |
| `check-connection.ts` | Checking the connection (`npm run db:check`, `db:check:neon`)     |
| `backup.ts`           | A `pg_dump` backup into `BACKUP_DIR` (`npm run db:backup`, `npm run app`) |
| `backup-plan.ts`      | Backup file names, "has a day passed", which old backups to delete (we keep 30) |
| `vercel-build.ts` | The Vercel build command (`vercel.json`): migrations on a production build, then `npm run build` |
| `vercel-build-plan.ts` | `planVercelBuild` - whether a Vercel build migrates and over which connection ([Migrations on Neon](#migrations-on-neon)) |
| `vercel-build-plan.test.ts` | Production migrates over the direct connection, preview does not, a missing or pooled connection stops the build |
| [`testing/`](testing/README.md) | The integration test harness: the test database and a clean state |

The generated migrations are in `drizzle/` at the project root.

Locally pages take the system user through `getSystemUser` (by way of `getCurrentUser`,
[`app/README.md`](../../app/README.md#sign-in-vercel-only)), not `seedSystemUser`:
viewing a page must not write to the database. If there is no user, the error says to
run `npm run db:seed`.

Functions like `seedSystemUser` take the database as an argument instead of taking `db`
from `client.ts`: that way the same logic works on both the development and the test
database.

## Schema decisions

**Derived statuses are not stored.** Tracked / Not tracked is "does the company have at
least one source with `is_tracked`", and OK / Has errors / Checking are computed from the
sources and the queue. The database keeps only `discovery_status` - the states of the Not
tracked tab (`not_checked`, `not_found`, `unsupported`, `check_failed`, `possible_page`),
which cannot be derived from anything. The fifth, `possible_page` (task 5.10): Find new
pages found a board only by name, and a person confirms it.

**The company address is stored twice.** `url` is the address as the user typed it,
including the path: `bosch.com/de` and `bosch.com/ua` are different companies.
`normalized_url` is the cleaned form of the same address, needed only for comparing
duplicates. The unique index is on the pair `(user_id, normalized_url)`, so one user adds
the same company only once, while different users can follow one company.

**The company's main site is required** - `url` and `normalized_url` are `NOT NULL` since
migration `0024` (task company-site-required). Before that both columns were nullable: an
ATS address gives no main site (`jobs.lever.co/spotify`), and it cannot be derived from
the slug (task 2.17). Before the migration, companies without a site were checked in both
databases: the working one had none, and two were deleted from the development one. A
database where they remain will not pass the migration - first fill in the site or delete
such companies.

**The source address is stored twice too.** `career_sources.normalized_url` appeared
together with companies without a site (task 2.17) and stayed: only a shared source
recognises the same company under another site (`findCompanyWithSource`). Normalization
lives in TypeScript (`normalizeCompanyUrl`) and cannot be written as an SQL expression, so
the result has to be stored.

**Duplicate sources are not forbidden.** `career_sources` deliberately has no unique index
on the address - and did not get one even when the check "this source already belongs to
another company" was needed. Uniqueness is needed within a user, and `career_sources` does
not store its owner: one index on one table cannot express this, because PostgreSQL cannot
do a unique constraint across a join. To make the index possible, `user_id` would have to
be denormalized and held by a composite foreign key to `companies(id, user_id)`, which in
turn needs a unique index on `companies(id, user_id)`. What that buys is atomicity against
the "two simultaneous Saves" race, which costs one extra row removed with the Remove
button. So the check stays friendly and lives in code
([`companies/source-duplicates.ts`](../companies/source-duplicates.ts)), and an index on
top of the existing column stays possible later - a one-line migration.

**The source label is optional.** `career_sources.label` keeps what the user tells sources
of one site apart by: three filters of `mozilla.org/en-US/careers/listings/` differ only in
`query`, and the raw URL does not tell them apart. The column is nullable, because a source
with its own domain needs no label, and an empty label is a legitimate state, not missing
data (task 2.16).

**An unsupported page is kept.** A source with `platform = unsupported` and `is_tracked =
false` stays in the database: the address will be useful if new ways of reading appear.

**Enumerated values are PostgreSQL types** (`pgEnum`), not text: the database itself will
not accept an invalid value, even if the write goes around our code. The cost: a new
platform means an `ALTER TYPE ... ADD VALUE` migration, and PostgreSQL cannot remove a
value from an enum.

**A `CHECK` on the company name.** `NOT NULL` does not catch an empty string, and an empty
name would give a blank row in the company list.

**Indexes are added by hand.** PostgreSQL does not index a foreign key automatically, so
there is an index on `career_sources.company_id`, and the company list is read by `(user_id,
name)` - the same pair it is sorted by unless the user picks Recently added.

**Vacancies (`vacancies`, task 3.04).**

- **The key is unique within a source** - the unique index `(source_id, key)`: "no repeated
  records within one source" is held by the database, not only the code. Across sources the
  same key is allowed - duplicates there are not merged. The key string itself
  (`id:<ID on the platform>` or `url:<cleaned address>`) is built by task 3.05.
- **There is no separate index on `source_id`:** the unique index starts with that column,
  and PostgreSQL uses it both for a source's vacancies and for cascade deletion.
- **A cascade from the source.** Deleting a source or a company takes its vacancies,
  including those in Favorites - the same rule as for Delete company.
- **`closed_at`, not a flag.** The Closed mark keeps the moment a vacancy disappeared from
  Favorites, so it is visible when it closed.
- **`is_applied` is a flag** (migration 0026): no screen shows when the user applied. It
  has no `check` tying it to `is_favorite`, because it survives Remove from Favorites.
- **There is no user in the table** - it comes through the source and the company, the
  same as for `career_sources` (the decision above).
- **The Jobs list** is sorted and paginated by `(first_detected_at, id)` - there is a
  separate index for that.
- **Two appearance dates.** `first_detected_at` is the start of the check that found the
  vacancy (Jobs is sorted by it), `created_at` is the moment the row was written by the
  database clock (migration 0007). The second is the boundary of Mark all as read: a check
  in progress writes vacancies with an earlier first date but a later second one
  ([`src/server/vacancies/README.md`](../vacancies/README.md#concurrent-changes)). There is no
  index on `created_at`: the query is limited to the user's vacancies anyway.

**Check runs (`check_runs`, task 4.01).** The test is `checks.integration.test.ts`.

- **A row is only a general check** (Check all or an auto-check), that is a History row.
  Check now and Retry are not written here.
- **The counters are stored, not computed from `check_tasks`.** A History row records the
  result as of the finish: Retry does not change it, and the tasks of a deleted source go
  with it, so numbers computed from the tasks would shift after the fact. `sources_checked`
  includes failed ones - the same as Sources checked in History.
- **One active check per user is a partial unique index** `(user_id) where finished_at is
  null`. Two simultaneous Check alls cannot slip past even the check in the code: the
  second `insert` gets a uniqueness violation
  ([docs/18/indexes-partial](https://www.postgresql.org/docs/18/indexes-partial.html),
  example 11.3).
- **`summary_shown_at`, not a flag** - like `closed_at`: the summary has to pop up once,
  even if the run finished while the tab was closed (task 4.06).

**Queue tasks (`check_tasks`, task 4.01).** The test is the same
`checks.integration.test.ts`.

- **Two kinds of tasks in one queue** (`kind`, migration 0010, task 5.10): `check` - checking
  one source (`source_id`), `discover` - Find new pages for one company (`company_id`). One
  queue rather than two tables: the shared limit of simultaneous tasks, claiming and
  returning stuck tasks work the same for both. The `check_tasks_target_matches_kind`
  CHECK requires exactly the target the kind needs.
- **`run_id` points to the general check** that created the task; for Check now, Retry and
  Find new pages it is `null`, because they are not recorded in History.
- **The priority is a `manual` / `background` enum, and the order of the values is the
  claim order.** "The ordering of the values in an enum type is the order in which the
  values were listed when the type was created"
  ([docs/18/datatype-enum](https://www.postgresql.org/docs/18/datatype-enum.html)), so
  `order by priority` puts manual tasks first without a separate weights table.
- **Deleting a source takes its tasks by cascade** - that is how unfinished ones get
  cancelled. A claimed one runs to the end, and the lifecycle discards its result because
  the source is gone ([`vacancies/README.md`](../vacancies/README.md)). A deleted source
  disappears from the Failed Sources Drawer by itself, and the run counters in `check_runs`
  do not change. That is why there is no `cancelled` status: the original plan expected it
  for Find pages, cancelled by closing the modal, but Find pages does not go through the
  queue (the next point).
- **Find pages in the modal does not go through the queue**: its subject is an address,
  not a saved company, and it runs right in the Server Action (task 5.07). Only Find new
  pages goes through the queue - it searches for companies already saved.
- **`locked_at`** - when a worker claimed the task. By it a task stuck in `running` goes
  back to the queue (task 4.02).
- **`error` is `jsonb` with a `CheckTaskError`**: the parser error as the parser returned
  it ([`parsers/types.ts`](../parsers/types.ts)), or a reason from the queue itself
  ([`queue/task-error.ts`](../queue/task-error.ts)). The Failed Sources Drawer shows the
  reason, and a new reason needs no migration. History does not show these details.
- **`skipped_vacancies`** is the parse warning: how many records the parser skipped
  because of bad data ([`parsers/README.md`](../parsers/README.md), "Shared format").
- **The queue index is partial** - `(priority, created_at) where status = 'queued'`: the
  queue always holds a handful of rows, while finished tasks pile up in the thousands.

**The queue lease (`queue_leases`, migration 0027, task 7.12)** belongs to no user, not even
through another table: the queue and its politeness limits are shared by all users. Why a row and not
an advisory lock, and the rules: [`queue/README.md`](../queue/README.md#lease).

**Sign-in sessions (`sessions`, migration 0028, task 7.07)** exist only online: one row
per signed-in browser, removed by cascade with its user. The id is a hash of the cookie
token, not the token. The rules: [`auth/README.md`](../auth/README.md#sessions).

## How the database structure changes

1. Edit `schema.ts`.
2. `npm run db:generate` - Drizzle compares the schema with the snapshot of the previous
   state (`drizzle/meta/*`) and writes the SQL file itself.
3. Read the generated SQL. It goes into git and is reviewed like ordinary code.
4. `npm run db:migrate` - applies the migrations the database has not seen yet. Nobody
   runs it by hand for the development database: `npm run dev` runs it first (`predev`,
   [README](../../../README.md#running-locally)). On Neon the production build does it
   ([Migrations on Neon](#migrations-on-neon)), for E2E `e2e/global-setup.ts`.

The database keeps a log of applied migrations in the `drizzle.__drizzle_migrations` table,
so running `db:migrate` again does nothing.

**Files in `drizzle/` are never edited by hand** - `drizzle-kit` writes them, and the
`protect-files.sh` hook blocks writes there. The snapshots in `drizzle/meta/` are needed in
git too: without them the next `generate` would not know the previous state of the schema.

**We do not use `drizzle-kit push`.** It changes the database directly, leaving no files:
nothing gets into git, there is no review, and nothing can reproduce the same structure on
Neon.

## The line between a migration and the seed

A migration changes the **structure** (tables, columns, indexes), the seed fills in the
**data** the app cannot work without. Row inserts do not go into migrations - otherwise
migrations stop being reproducible.

The seed has to be idempotent: running it twice gives the same result as running it once.
That takes `onConflictDoNothing()` rather than a plain `insert`. The
`system-user.integration.test.ts` integration test covers this.

**Demo companies are a third kind of data and a separate command.** `db:seed` creates what
the app cannot work without, and `db:seed:demo` adds companies so there is something to
click on the Companies page during manual testing. Thanks to this line, demo data cannot
accidentally reach the online version's database: only `db:seed` runs there.

The demo set's idempotency rests on a different rule than the system user's. The unique
index `(user_id, normalized_url)` guards a company, while `career_sources` deliberately has
no unique index, so sources are inserted **only together with a new company**: the script
does not touch an existing company at all, nor any source added or removed by hand.

The addresses in the set are real and verified - in stage 3 the same set was used to run
the parsers on real pages. `normalized_url` is not written into the data by hand:
`normalizeCompanyUrl` computes it, the same function as adding a company by hand.

## The connection pool and dev mode

`client.ts` keeps a connection pool: opening a connection to PostgreSQL takes time, so a
few connections stay open and are reused.

**One pool per process - in dev and in production**, cached in `globalThis`. In dev mode
Next reloads server modules after every code change, so a module variable would be reset -
a new pool on every reload, while the old one stayed with its connections open.
`globalThis` survives the reload.

Until task 3.23 the cache was on only outside production - "the module runs once". The
module does, but `getDb()` is called on every request, and `next start` created a new pool
on every call. E2E (which runs on a production build) ran into PostgreSQL's limit - "sorry,
too many clients already" - as soon as the unread counter (3.19) added a query to every
render. The test is `client.test.ts`.

**On Vercel the pool is handed to `attachDatabasePool`** from `@vercel/functions` (task
7.08, the author's decision of 05.12.2026). Fluid compute, on by default for new projects,
suspends a function between requests; the helper releases the pool's idle clients first,
so their Neon connections do not hang open
([docs](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package)).
It runs only with `VERCEL` set. The package is Vercel's own, has no install scripts, and
brings its OIDC helpers along (`@vercel/oidc`), which the app does not use. The
alternative, a short `idleTimeoutMillis`, is a guess at the suspend timing rather than
a signal from it.

**The connection is created on the first `getDb()` call, not when the module is
imported.** `next build` executes page modules to collect their configuration: while the
error about a missing `DATABASE_URL` was thrown on import, the build failed on a page that
makes no query during the build. Because of this, CI with only `TEST_DATABASE_URL` could
not build the app.

## Helper scripts

`seed.ts` and `check-connection.ts` run through `node` without a bundler - like the
project's other helper scripts ([the root README](../../../README.md#stack)). Hence the
`.ts` extension in their imports: native TypeScript in Node requires it.

`drizzle-kit` reads `.env` by itself, so we do not need the `dotenv` from the Drizzle docs
(checked empirically).

About the Drizzle version and why the API is checked against the types rather than the
site: [CLAUDE.md](../../../CLAUDE.md#stack).

## Neon

Online the database is Neon (task 7.01): organisation `odinokun` on the Free plan, project
`job-digger`, AWS Europe Central 1 (Frankfurt), Postgres 18 - the same major version as
the local `postgres:18`, so `pg_dump` / `pg_restore` work between them (task 7.06). The
schema and migrations are the same; only the connection string differs.

- **Compute is fixed at 0.25 CU.** The Free plan gives 100 CU-hours a month per project,
  and autoscaling up to 2 CU would burn them eight times faster. Idle compute is suspended
  after 5 minutes; the Free plan cannot change that
  ([plans](https://neon.com/docs/introduction/plans)).
- **Two connection strings.** The pooled one (`-pooler` in the host) goes through
  PgBouncer in transaction mode and is for the app. The direct one is for migrations,
  `pg_dump` and `pg_restore`. Over the pooled string `SET`, `LISTEN` / `NOTIFY` and
  session-level advisory locks do not work; `pg_advisory_xact_lock` in the queue
  (`queue/claim.ts`) lives inside a transaction and is fine
  ([connection pooling](https://neon.com/docs/connect/connection-pooling)). At 0.25 CU the
  direct string allows 105 connections, the pooled one 10,000.
- **`sslmode=verify-full`**, not the `sslmode=require` Neon puts in the string: with
  `require` current `pg` versions print a security warning
  ([Node.js guide](https://neon.com/docs/guides/node)).
- **Restore** on the Free plan reaches back 6 hours (up to 1 GB of changes), so backups
  are still our job (task 7.06).
- Connection strings live only in the author's files and in Vercel. Nobody pastes them into
  chats, issues or code.

Checking the connection: the author puts the pooled string into `.env.neon` as
`DATABASE_URL` (`.env*` never reaches git) and runs `npm run db:check:neon`. Node reads only
that file, so the local `.env` does not get in the way.

### Moving the data to Neon

`npm run db:move-to-neon` (`move-to-neon.ts`, task 7.06) moves the working database to
Neon once; the steps around it are in
[WORKING-INSTANCE.md](../../../WORKING-INSTANCE.md#moving-online). Decisions, checked
against [Neon's guide](https://neon.com/docs/import/migrate-from-postgres):

- **`pg_dump -Fc` piped into `pg_restore`**, both from the `postgres:18` image: the
  client matches Neon's PostgreSQL 18, and nothing new is installed. The local side runs
  in `job-digger-db`, the Neon side in a throwaway container (`neon.ts`).
- **The direct connection**, `MIGRATION_DATABASE_URL` in `.env.neon`: Neon advises
  against `pg_dump` over the pooled one. `.env.neon` is parsed by the script, not loaded
  with `--env-file`, because both files define `DATABASE_URL`.
- **`--no-owner --no-acl`**: Neon's roles are not superusers and cannot take over the
  local owner, and the local role does not exist there. The Neon role becomes the owner.
- **`--single-transaction`**: a failed restore leaves nothing behind, so it can simply
  be run again.
- **Only into an empty database.** The script refuses otherwise. The dump carries the
  migration history (`drizzle.__drizzle_migrations`), so the first production build
  finds nothing to migrate. After that build has run, Neon is no longer empty.
- **The check**: afterwards the row count of every schema table is compared on both
  sides, and a mismatch is an error.
- **Certificates**: the `postgres` image has no CA bundle, which libpq needs for
  `sslmode=verify-full`. The macOS bundle is mounted read-only, and the URL points
  `sslrootcert` at it. The URL goes into the container as an environment variable, so
  `ps` never shows the password.

### Backups of Neon

The Free plan restores only the last 6 hours ([plans](https://neon.com/docs/introduction/plans)),
so the backups stay on the Mac (the author's decision of 05.12.2026, task 7.06):
`npm run db:backup:neon` (`backup.ts --neon`) dumps Neon over the direct connection into
the same `BACKUP_DIR` as the local backups, named `neon-job_digger-<UTC time>.dump`, and
keeps 30 of them. `npm run backup:on` runs it once a day
([autostart README](../autostart/README.md#the-daily-neon-backup)). GitHub Actions
artifacts are not an option: downloading one needs only read access to the repository
([docs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)),
and this repository is public.

Restoring into an empty Neon database (not checked live), with `NEON_URL` the direct
string plus `&sslrootcert=/ca.pem`:

```sh
docker run --rm -i -v /private/etc/ssl/cert.pem:/ca.pem:ro -e NEON_URL postgres:18 \
  sh -c 'pg_restore --no-owner --no-acl --single-transaction -d "$NEON_URL"' < <file>.dump
```

### The system user online

The data moved from the local database (task 7.06) belongs to the system user. Online
the user is whoever signs in, found by email in lower case, and a first sign-in creates
a new, empty user (task 7.13). So once the data is on Neon, and before the author's
first sign-in, the system user's row gets the author's email:

```sh
npm run db:rename-system-user:neon -- <author's Google email>
```

Only the email changes, so companies, vacancy marks, settings and History keep their
`user_id`. The script refuses an email that already has a user (someone signed in
first: delete that empty user, then run it again) and a database without the system
user. It reads only `.env.neon`; locally the app runs as the system user and would not
find it after a rename.

## Migrations on Neon

The Vercel production build applies the migrations itself (task 7.14): `vercel.json` sets
`buildCommand` to `node src/server/db/vercel-build.ts`, which runs `npm run db:migrate`
and then `npm run build`. A deployment goes live only after its build succeeds, so new
code never reaches the production database before its migration.

- **Production only.** `planVercelBuild` checks `VERCEL_ENV`, which Vercel sets at build
  time too ([docs](https://vercel.com/docs/environment-variables/system-environment-variables)).
  A preview build does not migrate: it must not change the production database (task
  7.15).
- **No system variables, no build.** Vercel exposes `VERCEL` and `VERCEL_ENV` only with
  "Enable access to System Environment Variables" on. Without `VERCEL` the build stops:
  the app would otherwise run with the background loops on and sign-in off (task 7.07),
  and the build would skip the migrations.
- **The direct connection.** `MIGRATION_DATABASE_URL` holds the direct Neon string, in the
  Production environment of Vercel only. Only the migration's child process gets it as
  `DATABASE_URL`; the app keeps the pooled one. A production build without it, or with
  the pooled string (`-pooler` in the host), stops instead of deploying unmigrated.
  Errors never print the string.
- **Old code must survive a new migration.** If the build fails after the migration, the
  previous deployment should keep serving, now on the new schema (the Vercel docs do not
  say it in so many words; to confirm on the first deploy, task 7.08). So a migration only adds (a
  nullable or defaulted column, a new table); removing or renaming goes in a later PR,
  once no deployed code reads the old name (expand, then contract).
- **Undoing a bad migration:** Neon's restore on the Free plan reaches back 6 hours
  ([above](#neon)). Regular backups of the online database are task 7.06.
- Claude never runs `npm run db:migrate` directly. The development database migrates
  itself on `npm run dev` (whoever starts it, the author's decision of 13.12.2026), online
  the Vercel build does it.
