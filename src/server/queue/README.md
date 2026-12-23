# src/server/queue - the check queue

The queue lives in PostgreSQL, in the `check_runs` and `check_tasks` tables
([schema decisions](../db/README.md)), not in the memory of Next.js: so tasks survive
a server restart, and the code is the same locally and on Vercel
([`CLAUDE.md`](../../../CLAUDE.md#architecture)). What a claimed task actually runs and
who calls these functions in a loop is task 4.03.

Every function takes the database and the moment `now` from outside: so tests control
time, and the worker sets one moment per step.

## Files

| File                           | Role                                                         |
| ------------------------------ | ------------------------------------------------------------ |
| `claim.ts`                     | `claimTask(db, { now, maxRunning })` - claim the next task   |
| `claim.integration.test.ts`    | Order, the limit and simultaneous claims on a real database  |
| `finish.ts`                    | `finishTask(db, claimed, { now, outcome })` - the task result |
| `finish.integration.test.ts`   | Run counters and discarded late results                      |
| `finalize.ts`                  | `finalizeRuns(db, { now })` - close finished and stuck runs  |
| `finalize.integration.test.ts` | Both finishing rules and what they leave alone               |
| `drain.ts` | `drainQueue(options)` - the queue handler on Vercel: one pass within one function's time (7.03) |
| `drain.integration.test.ts` | A run from tasks to closing, a busy lease, the claim and wait deadlines |
| `queue-call.ts` | `handleQueueCall` - the `/api/queue` route; `kickQueue` - start a handler on Vercel (7.03) |
| `queue-call.test.ts` | Off locally and without the secret, 202 and the drain after the response, the next handler, logged failures |
| `lease.ts` | `acquireQueueLease`, `releaseQueueLease` - one queue handler at a time (7.12) |
| `lease.integration.test.ts` | Taking, refusing, renewing, taking over an expired lease, concurrent attempts, releasing |
| `parallel-checks.ts`           | `parseParallelChecks` - the `PARALLEL_SOURCE_CHECKS` ENV, the limit of simultaneous sources |
| `parallel-checks.test.ts`      | The default, the 1-10 range, invalid values                  |
| `recover.ts`                   | `recoverStaleTasks(db, { now })` - put stuck tasks back in the queue |
| `recover.integration.test.ts`  | Stuck, fresh and out-of-attempts tasks                       |
| `run-task.ts`                  | `runTask(db, client, claimed)` - check a source and record the result |
| `run-task.integration.test.ts` | Success, a site failure, a platform without a parser, an exception, a deleted source, handing off a search |
| `discover-task.ts` | `runDiscoverTask` - the Find new pages task for one company |
| `discover-task.integration.test.ts` | An added board and its first check, every status, another company's and the company's own page, one page per known ATS, a saved page that can be read now, a deleted company |
| `worker.ts`                    | `createQueueWorker(options)` - the worker loop with `start` and `stop` |
| `worker.integration.test.ts`   | A run from tasks to closing; nothing is claimed after `stop` |
| `start.ts`                     | `startQueueWorker()` - one loop per server process, the limit from ENV |
| `task-error.ts`                | `CheckTaskError` - what goes into `check_tasks.error`        |
| `test-fixtures.ts`             | A source, a company for search, a run and tasks for the queue's integration tests |

## Worker loop

`createQueueWorker` is a background loop, the same wherever it runs. A step of the
loop: put stuck tasks back (`recoverStaleTasks`), close runs (`finalizeRuns`), claim
tasks for the free slots. The next step comes `POLL_MS` (2 s) **after** the previous one
finishes, so steps never overlap.

The loop starts only locally, not on Vercel ([`server/README.md`](../README.md#background-loops)).

- A freed slot is filled as soon as a task finishes, not on the next step. A run closes
  on the nearest step - within 2 s after its last task.
- How many tasks run in this process is capped by `maxRunning`, and how many run across
  all processes together is held by the claim in the database.
- A failed step (for example, the database being unavailable) goes to the log and does
  not stop the loop.
- The timer does not keep the process alive (`unref`): the server stops without waiting
  for the queue. A task interrupted this way is brought back by `recoverStaleTasks`.
- `stop()` waits for all the work started - steps, refills and tasks. Otherwise a claim
  in progress would start a task after the stop, and in tests it would write to the
  database after it was cleared.

## Claiming

- **Order:** `manual` first, then `background`; within each, the older first. The enum
  itself sets the priority order ([database README](../db/README.md)).
- **One task - one worker.** The next task is chosen with `select ... for update skip
  locked`: a row held by another transaction is skipped, not waited for
  ([docs/18/sql-select](https://www.postgresql.org/docs/18/sql-select.html), "The
  Locking Clause").
- **The limit of simultaneous tasks is shared by all processes**, so it is checked in
  the database, not in memory. "How many are already `running`" and the claim are one
  transaction under `pg_advisory_xact_lock`: without it several simultaneous claims see
  a free slot and together exceed the limit - the test for this failed every time
  without the lock. The lock is released at the end of the transaction
  ([docs/18/functions-admin](https://www.postgresql.org/docs/18/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS)).
  Claims therefore go one at a time, but each takes a few milliseconds, and we have a
  handful of workers.
- A claimed task gets `running`, `locked_at = now` and `attempts + 1`. `locked_at` goes
  back to the worker as the sign that it owns the task.

## Running a task

- `runTask` checks the source with the shared `checkSource`
  ([`checks/README.md`](../checks/README.md)) and passes the outcome to `finishTask`.
- **The check moment is the claim moment** (`locked_at`): the discovery date of new
  vacancies and the source state are counted from it. `finished_at` is the clock at the
  moment of finishing.
- **A platform without a parser** - the task succeeds with zeros, and the source state
  does not change: the same way Check now silently skips such a source.
- **An exception during a check** is a bug in our code, because parsers return site
  failures as values. The task becomes `failed` at once with the reason `crashed`, and
  the exception goes to the log. Without this it would hang in `running` until
  `recoverStaleTasks` brought it back, three times over.
- If the source was deleted after the claim, nothing is checked and the result is
  `false`.

## Page search

A `discover` task (Find new pages, task 5.10) is claimed, brought back and capped by the
shared limit the same way as a check - only running it differs. `runTask` hands it to
`runDiscoverTask`:

- the search and writing its result are in
  [`checks/search-company.ts`](../checks/README.md#files). The search is the same as Find
  pages (`discoverCompany`), and `decideNewPages` decides what to add, which saved pages
  to start reading and which status to set ([`discovery/README.md`](../discovery/README.md));
- the sources, the status and the first check of the pages are written in one
  transaction. The first check is background `check` tasks without a run: it is neither a
  manual action nor a general check, so it does not reach History;
- a page that Check now has added to the same company meanwhile is not added twice
  ([`checks/README.md`](../checks/README.md#find-new-pages));
- an exception (including a refused insert, if another company took the page in the
  meantime) makes the task `crashed`, and the company gets Check failed;
- a company deleted after the claim took the task with it by cascade - the result is
  `false`.

## Result

- `finishTask` sets `succeeded` or `failed`, `finished_at`, the parser error or the number
  of skipped records (parse warning), and in the same transaction adds the result to the
  run counters: `sources_checked + 1`, for a failed one also `sources_failed + 1`, for a
  successful one the new and removed vacancies. The worker learns how many vacancies are
  new and removed from the lifecycle (task 4.03).
- **A late result is discarded** (`false`): the task is updated only while it is
  `running` with the same `locked_at` the claim handed out. A worker whose task was taken
  away as stuck and given to another overwrites nothing. The same if the source was
  deleted: the task row is gone.
- **A finished run does not change** - the History row records the result as of the
  finish. Tasks without a run (Check now, Retry) do not touch the counters.

## Stuck tasks

- A task that stays `running` longer than `STALE_AFTER_MS` (10 min) counts as stuck: the
  process crashed, the server was killed, the computer went to sleep. It goes back to the
  queue - `queued`, `locked_at = null` - and the next claim takes it.
- 10 minutes leave room for a long source (up to `VACANCIES_TO_CHECK` vacancies, which for
  PeopleForce is 50 pages, each with a timeout and retries), but are less than the 15
  minutes without movement after which a run is closed. If a real check takes longer
  anyway, nothing breaks: the task runs a second time, and `finishTask` discards the
  first worker's result.
- **`MAX_ATTEMPTS` (3) attempts.** A task stuck on the last one becomes `failed` with the
  reason `stalled` and counts as failed in the run. Otherwise a source that crashes the
  worker every time would circle in the queue forever. These are not request retries to
  the site - the HTTP client does those ([`http/README.md`](../http/README.md)), and the
  limit of two retries applies to them.

## Finishing a run

`finalizeRuns` closes a general check by one of two rules.

- **No unfinished tasks are left** (no `queued` or `running`) - the run ended at the
  moment its last task finished. If there are no tasks at all because their sources were
  deleted, at the moment `now`.
- **The run has not moved for `IDLE_RUN_MS` (15 min).** Movement is the start of the run,
  or the claim or finish of any of its tasks. Such a run was interrupted by the computer
  sleeping or the server being killed, and without this rule it would block Check all and
  auto-checks forever. The run is closed at the moment of its last movement, so that
  Duration in History shows the work, not the sleep. The counters stay "with whatever
  numbers there are", and the unfinished tasks become `failed` with the reason
  `abandoned`: that way they reach the Failed Sources Drawer and can be retried with
  Retry, and the queue does not finish them after the History row is already recorded. A
  worker still holding such a task will not record its result - the task is no longer
  `running`.
- 15 minutes are more than `STALE_AFTER_MS` (10 min): a stuck task has time to go back to
  the queue before the run decides that nothing is moving.
- **A known limit - several users.** The limit of simultaneous tasks is shared, and the
  queue goes by age, so a run waiting behind another user's 300 tasks also has "no
  movement". For the local version with one user this cannot happen; online (stage 7) the
  rule will have to be revisited.
- Tasks outside runs (Check now, Retry) are not subject to these rules.

## Lease

One queue handler at a time (task 7.12). Locally there is one process and its loop, so
this is not needed there. On Vercel the hourly schedule, Check all and the queue's
self-restart can start several functions at once, while politeness towards sites
(`http/host-limiter.ts`) is counted in the memory of one process: two handlers would hit
the same host twice as often. Who uses the lease is the Vercel queue handler,
[`drainQueue`](#draining-on-vercel).

- **A row, not a session advisory lock.** Neon's pooled connection goes through PgBouncer
  in transaction mode and keeps no session state between transactions
  ([db README](../db/README.md#neon)). The row is `queue_leases`: the lease name, the
  holder and `expires_at`.
- **`acquireQueueLease`** is one upsert. It takes the lease if there is none, if it has
  expired or if it is the holder's own - the last case renews it. Any other holder gets
  `false` and leaves. Simultaneous attempts need no extra lock: the primary key lets one
  insert through, and the rest become an update that matches only an expired lease or
  their own (the test runs five at once).
- **`QUEUE_LEASE_TTL_MS` is 60 s**, and the handler renews the lease on every step. A
  function Vercel stopped without releasing the lease is replaced within a minute, and a
  lease is never held by a handler that is no longer running for long.
- **`releaseQueueLease` frees only the holder's own lease.** A handler whose lease expired
  and was taken over must not free it for a third one.

## Draining on Vercel

On Vercel there is no background loop ([`server/README.md`](../README.md#background-loops)),
and a function lives only while it serves a request (task 7.03). The queue is run by
`POST /api/queue` instead: the route answers 202 at once and drains the queue in
`after()` from `next/server` (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`).

- **Who calls it.** Everyone who queues tasks: the schedule call
  ([`checks/README.md`](../checks/README.md#schedule-call)), and Check all, Find new pages
  and Retry through `wakeQueueAfterAction` ([`app/README.md`](../../app/README.md#api)).
  Check now checks on its own, without the queue. The schedule call wakes the queue every
  hour even when it queued nothing, so tasks a stopped handler left behind are picked up.
- **`handleQueueCall`** is off (404) where the local loop runs the queue: two handlers in
  one process would double the load on sites. Otherwise it is guarded by the same
  `SCHEDULE_SECRET` as the schedule call (`refuseWithoutSecret`): whoever knows the secret
  can queue checks through the schedule anyway.
- **The time budget.** On Hobby a function lives up to 300 s, and the work in `after()`
  counts against the same limit
  ([docs](https://vercel.com/docs/functions/configuring-functions/duration)); the route
  sets `maxDuration = 300`. `drainQueue` claims new tasks for `CLAIM_FOR_MS` (4 min) and
  waits for running ones until `WAIT_FOR_MS` (4.5 min). A task still running then is left
  behind: if Vercel stops it, `recoverStaleTasks` brings it back.
- **A check fits in one handler** (task 7.05). Its length is set by the busiest host, not by
  the number of sources: requests to one host start at least 2 s apart
  ([`http/README.md`](../http/README.md)), so 45 Workable sources take about 90 s whatever
  the rest do. Online, the 34 checks of 190-198 sources on 13-22.12.2026 took 87-118 s, and
  none was cut short. One handler has time for about 120 requests to one host; past that the
  queue restarts itself.
- **Memory.** A Hobby function gets 2 GB
  ([docs](https://vercel.com/docs/functions/limitations)). Five Ashby responses of 29 MB,
  close to the limit for one response, read and parsed at the same time peak at 0.8 GB
  (measured locally, 22.12.2026).
- **A step** is the same as in the worker loop - `recoverStaleTasks`, `finalizeRuns`, claims
  for the free slots - plus renewing the [lease](#lease). A lost lease ends the pass. Queued
  tasks that cannot be claimed because the shared limit is taken by stuck `running` tasks
  are waited for until the claim deadline, not given up on: otherwise every handler would
  start the next one at once. After the last step `finalizeRuns` runs once more: the
  last task can finish between a step's `finalizeRuns` and its exit check, and its run would
  stay open until the next handler.
- **The result:** `busy` - another handler holds the lease and will take the tasks; `done`;
  `more` - queued tasks are left, and the route calls `kickQueue` on its own origin to
  start the next handler. That is the queue's self-restart.
- **"Is anything left" is checked after the lease is released.** A task queued between the
  last claim and the release got `busy` from its own handler call, and only this check
  starts a handler for it.
- **The address is the origin of the incoming request**, not `VERCEL_URL`: Standard
  Protection closes the generated `*.vercel.app` address but not the production domain
  ([docs](https://vercel.com/docs/deployment-protection)).
- **`kickQueue` never throws.** A refused or failed call goes to the log; the tasks stay
  queued, and the next hourly schedule call starts a handler.
