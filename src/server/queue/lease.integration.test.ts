import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { queueLeases } from "../db/schema.ts";
import { testDb } from "../db/testing/test-db.ts";
import {
  acquireQueueLease,
  QUEUE_LEASE_TTL_MS,
  releaseQueueLease,
} from "./lease.ts";

const now = new Date("2026-12-04T10:00:00Z");
const first = "11111111-1111-4111-8111-111111111111";
const second = "22222222-2222-4222-8222-222222222222";

function later(ms: number): Date {
  return new Date(now.getTime() + ms);
}

async function leaseRow() {
  const [row] = await testDb.select().from(queueLeases);
  return row;
}

describe("acquireQueueLease", () => {
  it("takes a free lease until the TTL runs out", async () => {
    expect(await acquireQueueLease(testDb, { holder: first, now })).toBe(true);

    const row = await leaseRow();
    expect(row?.holder).toBe(first);
    expect(row?.expiresAt).toEqual(later(QUEUE_LEASE_TTL_MS));
  });

  it("refuses another holder while the lease is still valid", async () => {
    await acquireQueueLease(testDb, { holder: first, now });

    const taken = await acquireQueueLease(testDb, {
      holder: second,
      now: later(QUEUE_LEASE_TTL_MS - 1),
    });

    expect(taken).toBe(false);
    expect((await leaseRow())?.holder).toBe(first);
  });

  it("renews the holder's own lease", async () => {
    await acquireQueueLease(testDb, { holder: first, now });

    const renewedAt = later(30_000);
    expect(
      await acquireQueueLease(testDb, { holder: first, now: renewedAt }),
    ).toBe(true);

    expect((await leaseRow())?.expiresAt).toEqual(
      new Date(renewedAt.getTime() + QUEUE_LEASE_TTL_MS),
    );
  });

  it("lets another holder take an expired lease", async () => {
    // The function that held it was stopped without releasing the lease.
    await acquireQueueLease(testDb, { holder: first, now });

    const takenAt = later(QUEUE_LEASE_TTL_MS);
    expect(
      await acquireQueueLease(testDb, { holder: second, now: takenAt }),
    ).toBe(true);

    const row = await leaseRow();
    expect(row?.holder).toBe(second);
    expect(row?.expiresAt).toEqual(
      new Date(takenAt.getTime() + QUEUE_LEASE_TTL_MS),
    );
  });

  it("gives the lease to exactly one of several simultaneous attempts", async () => {
    // The hourly schedule, Check all and a restart can start handlers together.
    const holders = Array.from(
      { length: 5 },
      (_, i) => `00000000-0000-4000-8000-00000000000${i}`,
    );
    // Warm the pool first: otherwise the first attempt finishes before the
    // others even connect, and there is no race to test.
    await Promise.all(holders.map(() => testDb.execute(sql`select 1`)));

    const results = await Promise.all(
      holders.map((holder) => acquireQueueLease(testDb, { holder, now })),
    );

    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await leaseRow())?.holder).toBe(holders[results.indexOf(true)]);
  });
});

describe("releaseQueueLease", () => {
  it("frees the lease so another holder can take it at once", async () => {
    await acquireQueueLease(testDb, { holder: first, now });

    await releaseQueueLease(testDb, { holder: first });

    expect(
      await acquireQueueLease(testDb, { holder: second, now: later(1_000) }),
    ).toBe(true);
  });

  it("leaves another holder's lease alone", async () => {
    // A handler whose lease expired and was taken over must not free it for a third.
    await acquireQueueLease(testDb, { holder: second, now });

    await releaseQueueLease(testDb, { holder: first });

    expect((await leaseRow())?.holder).toBe(second);
  });
});
