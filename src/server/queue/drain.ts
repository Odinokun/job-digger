/**
 * The queue handler on Vercel: one pass over the queue within one function's
 * time. The rules are in the README.md next to this file, "Draining on Vercel".
 */
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { checkTasks } from "../db/schema.ts";
import type { HttpClient } from "../http/client.ts";
import { claimTask } from "./claim.ts";
import { finalizeRuns } from "./finalize.ts";
import { acquireQueueLease, releaseQueueLease } from "./lease.ts";
import { recoverStaleTasks } from "./recover.ts";
import { runTask } from "./run-task.ts";
import { POLL_MS } from "./worker.ts";

/** New tasks are claimed for 4 minutes of the function's 5. */
export const CLAIM_FOR_MS = 240_000;

/** Tasks still running are waited for until 4.5 minutes, then left behind. */
export const WAIT_FOR_MS = 270_000;

/**
 * `busy` - another handler holds the lease; `more` - queued tasks are left and
 * the caller starts the next handler; `done` - nothing is queued.
 */
export type DrainResult = "busy" | "done" | "more";

export interface DrainOptions {
  db: NodePgDatabase;
  client: HttpClient;
  /** The limit of simultaneous tasks - shared by all processes (`claim.ts`). */
  maxRunning: number;
  /** This handler's own random id, the lease holder. */
  holder: string;
  pollMs?: number;
  claimForMs?: number;
  waitForMs?: number;
}

export async function drainQueue({
  db,
  client,
  maxRunning,
  holder,
  pollMs = POLL_MS,
  claimForMs = CLAIM_FOR_MS,
  waitForMs = WAIT_FOR_MS,
}: DrainOptions): Promise<DrainResult> {
  const startedAt = Date.now();

  if (!(await acquireQueueLease(db, { holder, now: new Date() }))) {
    return "busy";
  }

  const inFlight = new Set<Promise<void>>();

  try {
    for (;;) {
      const now = new Date();
      const elapsed = now.getTime() - startedAt;
      if (elapsed >= waitForMs) break;

      // Renewed on every step. A lost lease means another handler took over.
      if (!(await acquireQueueLease(db, { holder, now }))) break;

      await recoverStaleTasks(db, { now });
      await finalizeRuns(db, { now });

      const claiming = elapsed < claimForMs;
      while (claiming && inFlight.size < maxRunning) {
        const claimed = await claimTask(db, { now: new Date(), maxRunning });
        if (claimed === null) break;

        const running: Promise<void> = runTask(db, client, claimed)
          .then(
            () => {},
            (error: unknown) => {
              console.error(`Check task ${claimed.id} failed to finish`, error);
            },
          )
          .finally(() => inFlight.delete(running));
        inFlight.add(running);
      }

      // Queued tasks that cannot be claimed yet (the shared limit is taken by
      // tasks stuck in `running`) are waited for, not given up on: leaving
      // would make the next handler start at once, over and over.
      if (inFlight.size === 0 && (!claiming || !(await hasQueuedTasks(db)))) {
        break;
      }

      await Promise.race([sleep(pollMs), ...inFlight]);
    }

    // The last task can finish after this step's `finalizeRuns` but before the
    // exit check, and its run would stay open until the next handler.
    await finalizeRuns(db, { now: new Date() });
  } finally {
    await releaseQueueLease(db, { holder });
  }

  // Checked after the release: tasks queued just before it got a refusal
  // (`busy`) from their own handler call, and only this answer starts one.
  return (await hasQueuedTasks(db)) ? "more" : "done";
}

async function hasQueuedTasks(db: NodePgDatabase): Promise<boolean> {
  const rows = await db
    .select({ id: checkTasks.id })
    .from(checkTasks)
    .where(eq(checkTasks.status, "queued"))
    .limit(1);

  return rows.length > 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
