/**
 * The queue lease: one queue handler at a time. The rules are in the README.md
 * next to this file, "Lease".
 */
import { eq, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { queueLeases } from "../db/schema.ts";

const LEASE_NAME = "queue";

/**
 * How long a lease lives without being renewed. The handler renews it on every
 * step, so a handler that was stopped without releasing it is replaced within a
 * minute.
 */
export const QUEUE_LEASE_TTL_MS = 60_000;

export interface LeaseInput {
  /** The handler's own random id. */
  holder: string;
  now: Date;
}

/**
 * Takes the lease or renews it. `false` means another holder has a valid one.
 *
 * One upsert, so concurrent attempts need no extra lock: the primary key lets one
 * insert through, and the others turn into an update that only matches an expired
 * lease or their own.
 */
export async function acquireQueueLease(
  db: NodePgDatabase,
  { holder, now }: LeaseInput,
): Promise<boolean> {
  const expiresAt = new Date(now.getTime() + QUEUE_LEASE_TTL_MS);

  const rows = await db
    .insert(queueLeases)
    .values({ name: LEASE_NAME, holder, expiresAt })
    .onConflictDoUpdate({
      target: queueLeases.name,
      set: { holder, expiresAt },
      setWhere: or(
        sql`${queueLeases.expiresAt} <= ${now}`,
        eq(queueLeases.holder, holder),
      ),
    })
    .returning({ name: queueLeases.name });

  return rows.length > 0;
}
