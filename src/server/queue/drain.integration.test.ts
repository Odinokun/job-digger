import { fileURLToPath } from "node:url";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { checkRuns, checkTasks, queueLeases } from "../db/schema.ts";
import { testDb } from "../db/testing/test-db.ts";
import { createHttpClient, type HttpClient } from "../http/client.ts";
import type { HostLimiter } from "../http/host-limiter.ts";
import { startFakeWeb, type FakeWeb } from "../http/testing/fake-web.ts";
import { drainQueue, type DrainOptions } from "./drain.ts";
import { acquireQueueLease } from "./lease.ts";
import { activeRun, greenhouseSource, task } from "./test-fixtures.ts";

/** Request scheduling is not checked here - it has its own tests. */
const noLimits: HostLimiter = { run: (_host, work) => work() };

const holder = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";

let fakeWeb: FakeWeb;

beforeAll(async () => {
  fakeWeb = await startFakeWeb({
    root: fileURLToPath(new URL("../http/testing/responses", import.meta.url)),
    port: 0,
  });
});

afterAll(async () => {
  await fakeWeb.close();
});

function fakeClient(): HttpClient {
  return createHttpClient({
    fakeOrigin: fakeWeb.origin,
    limiter: noLimits,
    sleep: async () => {},
    timeoutMs: 1000,
  });
}

function drain(options: Partial<DrainOptions> = {}) {
  return drainQueue({
    db: testDb,
    client: fakeClient(),
    maxRunning: 2,
    holder,
    pollMs: 10,
    ...options,
  });
}

async function taskStatus(id: string) {
  const [row] = await testDb
    .select({ status: checkTasks.status })
    .from(checkTasks)
    .where(eq(checkTasks.id, id));
  return row.status;
}

async function leases() {
  return testDb.select().from(queueLeases);
}

describe("drainQueue", () => {
  it("checks every task of a run, closes the run and frees the lease", async () => {
    const runId = await activeRun(testDb, { sourcesTotal: 3 });
    for (const board of ["discord", "discord", "missing"]) {
      const sourceId = await greenhouseSource(testDb, board);
      await task(testDb, { sourceId, runId });
    }

    expect(await drain()).toBe("done");

    const [run] = await testDb
      .select()
      .from(checkRuns)
      .where(eq(checkRuns.id, runId));
    expect(run.finishedAt).not.toBeNull();
    expect(run).toMatchObject({ sourcesChecked: 3, sourcesFailed: 1 });
    expect(await leases()).toEqual([]);
  });

  it("leaves at once while another handler holds the lease", async () => {
    await acquireQueueLease(testDb, { holder: other, now: new Date() });
    const sourceId = await greenhouseSource(testDb, "discord");
    const id = await task(testDb, { sourceId });

    expect(await drain()).toBe("busy");

    expect(await taskStatus(id)).toBe("queued");
    expect((await leases())[0]?.holder).toBe(other);
  });

  it("claims nothing after the claim deadline and reports what is left", async () => {
    const sourceId = await greenhouseSource(testDb, "discord");
    const id = await task(testDb, { sourceId });

    expect(await drain({ claimForMs: 0 })).toBe("more");

    expect(await taskStatus(id)).toBe("queued");
    expect(await leases()).toEqual([]);
  });

  it("stops waiting for a hung task at the wait deadline", async () => {
    const sourceId = await greenhouseSource(testDb, "discord");
    const id = await task(testDb, { sourceId });
    const hung = new Promise<never>(() => {});
    const hangingClient: HttpClient = { get: () => hung, post: () => hung };

    const result = await drain({ client: hangingClient, waitForMs: 100 });

    // The hung task stays `running`: `recoverStaleTasks` brings it back later.
    expect(result).toBe("done");
    expect(await taskStatus(id)).toBe("running");
    expect(await leases()).toEqual([]);
  });
});
