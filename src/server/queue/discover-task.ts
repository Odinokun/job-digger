/**
 * Running the Find new pages task for one Not tracked company (task 5.10). The
 * rules are in the README.md next to this file, "Page search".
 */
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import {
  savePageSearch,
  searchCompanyPages,
} from "../checks/search-company.ts";
import { careerSources, checkTasks, companies } from "../db/schema.ts";
import type { HttpClient } from "../http/client.ts";
import type { ClaimedTask } from "./claim.ts";
import { finishTask, type TaskOutcome } from "./finish.ts";

export interface RunDiscoverTaskOptions {
  /** The clock for `finished_at`. Tests pass a fixed moment. */
  clock?: () => Date;
}

/** A successful search: it counts no vacancies and has no run counters. */
const DONE: TaskOutcome = {
  ok: true,
  newVacancies: 0,
  removedVacancies: 0,
  skipped: 0,
};

/**
 * Searches for the company's pages, adds the reliable findings as sources,
 * queues their first check and records the status of the Not tracked tab.
 *
 * Returns `false` if the result is discarded: the company was deleted, or the
 * task already belongs to another worker (`finishTask`).
 */
export async function runDiscoverTask(
  db: NodePgDatabase,
  client: HttpClient,
  claimed: Extract<ClaimedTask, { kind: "discover" }>,
  { clock = () => new Date() }: RunDiscoverTaskOptions = {},
): Promise<boolean> {
  const [company] = await db
    .select({
      id: companies.id,
      userId: companies.userId,
      name: companies.name,
      url: companies.url,
    })
    .from(companies)
    .where(eq(companies.id, claimed.companyId));

  // The company was deleted after the claim - the task went with it.
  if (company === undefined) return false;

  let outcome: TaskOutcome = DONE;
  try {
    const search = await searchCompanyPages(db, client, company);

    await db.transaction(async (tx) => {
      const saved = await savePageSearch(tx, company, search);

      // There is nothing to check: the company was deleted, or the status says why
      // there is still no page to read.
      if (!saved || search.decision.status !== null) return;

      // The first check of the pages, as after Save (5.09), but in the background
      // and outside History: it is neither a manual action nor a general check.
      const tracked = await tx
        .select({ id: careerSources.id })
        .from(careerSources)
        .where(
          and(
            eq(careerSources.companyId, company.id),
            eq(careerSources.isTracked, true),
          ),
        );
      if (tracked.length > 0) {
        await tx.insert(checkTasks).values(
          tracked.map((source) => ({
            kind: "check" as const,
            sourceId: source.id,
            priority: "background" as const,
          })),
        );
      }
    });
  } catch (error) {
    // The search returns site failures as values, so what reaches here is a bug
    // in our code or a refused insert. The status tells the user it is worth
    // trying again.
    console.error(`Discover task ${claimed.id} crashed`, error);
    await db
      .update(companies)
      .set({ discoveryStatus: "check_failed" })
      .where(eq(companies.id, company.id));
    outcome = { ok: false, error: { reason: "crashed" } };
  }

  return finishTask(db, claimed, { now: clock(), outcome });
}
