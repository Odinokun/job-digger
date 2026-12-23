import { fileURLToPath } from "node:url";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CareerPlatform } from "../../lib/companies/platform.ts";
import {
  careerSources,
  checkRuns,
  companies,
  users,
  vacancies,
} from "../db/schema.ts";
import { seedSystemUser } from "../db/system-user.ts";
import { testDb } from "../db/testing/test-db.ts";
import { createHttpClient, type HttpClient } from "../http/client.ts";
import type { HostLimiter } from "../http/host-limiter.ts";
import type { ParserError } from "../parsers/types.ts";
import { startFakeWeb, type FakeWeb } from "../http/testing/fake-web.ts";
import { companyToDiscover, task } from "../queue/test-fixtures.ts";
import { checkCompany } from "./check-company.ts";
import { companySiteValues } from "../db/testing/company-values.ts";

/** Request scheduling is not checked here - it has its own tests. */
const noLimits: HostLimiter = { run: (_host, task) => task() };

const CHECKED_AT = new Date("2026-11-18T10:00:00Z");
/** The Discord board in the fake server's saved responses - 26 vacancies. */
const DISCORD_BOARD_SIZE = 26;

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

function client() {
  return createHttpClient({
    fakeOrigin: fakeWeb.origin,
    limiter: noLimits,
    sleep: async () => {},
    timeoutMs: 1000,
  });
}

interface SourceSeed {
  url: string;
  platform?: CareerPlatform;
  isTracked?: boolean;
  consecutiveFailures?: number;
  lastSuccessAt?: Date;
  lastError?: ParserError;
}

/** A company of the system user with sources - returns the company and source ids. */
async function companyWith(...sources: SourceSeed[]) {
  const user = await seedSystemUser(testDb);
  const [company] = await testDb
    .insert(companies)
    .values({
      userId: user.id,
      name: "Discord",
      ...companySiteValues("Discord"),
    })
    .returning();
  const rows = await testDb
    .insert(careerSources)
    .values(
      sources.map(({ url, platform = "greenhouse", ...rest }) => ({
        companyId: company.id,
        url: `https://${url}`,
        normalizedUrl: url,
        platform,
        ...rest,
      })),
    )
    .returning();

  return {
    userId: user.id,
    companyId: company.id,
    sourceIds: rows.map((row) => row.id),
  };
}

function check(userId: string, companyId: string) {
  return checkCompany(testDb, client(), {
    userId,
    companyId,
    checkedAt: CHECKED_AT,
  });
}

async function sourceRow(id: string) {
  const [row] = await testDb
    .select()
    .from(careerSources)
    .where(eq(careerSources.id, id));

  return row;
}

async function vacancyCount(sourceId: string) {
  const rows = await testDb
    .select()
    .from(vacancies)
    .where(eq(vacancies.sourceId, sourceId));

  return rows.length;
}

/** The user deletes the company while a site's response is still on its way. */
function clientDeleting(companyId: string): HttpClient {
  const real = client();

  return {
    async get(url, request) {
      await testDb.delete(companies).where(eq(companies.id, companyId));
      return real.get(url, request);
    },
    post: (url, json, request) => real.post(url, json, request),
  };
}

describe("checkCompany", () => {
  it("reads a Greenhouse source into unread vacancies and marks it checked", async () => {
    const { userId, companyId, sourceIds } = await companyWith({
      url: "job-boards.greenhouse.io/discord",
      consecutiveFailures: 2,
      lastError: { reason: "bad-status", status: 500 },
    });

    const result = await check(userId, companyId);

    expect(result).toEqual({ ok: true, search: null });
    expect(await vacancyCount(sourceIds[0])).toBe(DISCORD_BOARD_SIZE);
    expect(await sourceRow(sourceIds[0])).toMatchObject({
      lastCheckedAt: CHECKED_AT,
      lastSuccessAt: CHECKED_AT,
      consecutiveFailures: 0,
      lastError: null,
    });
  });

  it("counts a failed source and keeps its vacancies", async () => {
    const lastSuccess = new Date("2026-11-10T10:00:00Z");
    const { userId, companyId, sourceIds } = await companyWith({
      // The board is not among the saved responses - the fake server gives 404.
      url: "job-boards.greenhouse.io/missing",
      consecutiveFailures: 1,
      lastSuccessAt: lastSuccess,
    });
    await testDb.insert(vacancies).values({
      sourceId: sourceIds[0],
      key: "id:1",
      title: "Designer",
      url: "https://job-boards.greenhouse.io/missing/jobs/1",
    });

    const result = await check(userId, companyId);

    expect(result).toEqual({ ok: true, search: null });
    expect(await vacancyCount(sourceIds[0])).toBe(1);
    expect(await sourceRow(sourceIds[0])).toMatchObject({
      lastCheckedAt: CHECKED_AT,
      lastSuccessAt: lastSuccess,
      consecutiveFailures: 2,
      // The reason the card shows in red (task source-error-visible).
      lastError: { reason: "not-found" },
    });
  });

  it("skips untracked sources and pages nothing can read", async () => {
    const { userId, companyId, sourceIds } = await companyWith(
      { url: "job-boards.greenhouse.io/discord", isTracked: false },
      { url: "acme.example/careers", platform: "unsupported" },
    );

    await check(userId, companyId);

    for (const id of sourceIds) {
      expect(await vacancyCount(id)).toBe(0);
      expect(await sourceRow(id)).toMatchObject({ lastCheckedAt: null });
    }
  });

  it("checks every tracked source of the company", async () => {
    const { userId, companyId, sourceIds } = await companyWith(
      { url: "job-boards.greenhouse.io/discord" },
      { url: "job-boards.greenhouse.io/missing" },
    );

    await check(userId, companyId);

    expect(await sourceRow(sourceIds[0])).toMatchObject({
      lastCheckedAt: CHECKED_AT,
      consecutiveFailures: 0,
    });
    expect(await sourceRow(sourceIds[1])).toMatchObject({
      lastCheckedAt: CHECKED_AT,
      consecutiveFailures: 1,
    });
  });

  it("refuses while the user's general check is running", async () => {
    // The company is being checked in the general check anyway - we do not create
    // duplicate tasks (src/server/checks/README.md).
    const { userId, companyId, sourceIds } = await companyWith({
      url: "job-boards.greenhouse.io/discord",
    });
    await testDb.insert(checkRuns).values({ userId, startedAt: CHECKED_AT });

    expect(await check(userId, companyId)).toEqual({
      ok: false,
      reason: "check-running",
    });
    expect(await vacancyCount(sourceIds[0])).toBe(0);
  });

  it("does not check a company of another user", async () => {
    const { companyId, sourceIds } = await companyWith({
      url: "job-boards.greenhouse.io/discord",
    });
    const [stranger] = await testDb
      .insert(users)
      .values({ email: "stranger@job-digger.local" })
      .returning();

    const result = await check(stranger.id, companyId);

    expect(result).toEqual({ ok: false, reason: "not-found" });
    expect(await vacancyCount(sourceIds[0])).toBe(0);
  });

  it("drops the result when the company is deleted while it is being read", async () => {
    const { userId, companyId } = await companyWith({
      url: "job-boards.greenhouse.io/discord",
    });

    const result = await checkCompany(testDb, clientDeleting(companyId), {
      userId,
      companyId,
      checkedAt: CHECKED_AT,
    });

    expect(result).toEqual({ ok: true, search: null });
    expect(await testDb.select().from(vacancies)).toEqual([]);
  });
});

/** What is added and which status is set: `queue/discover-task.integration.test.ts`. */
describe("checkCompany for a company with nothing to read", () => {
  /** The Lever board in the fake server's saved responses. */
  const LEVER_BOARD_SIZE = 10;

  /** The sites are described in src/server/http/testing/README.md. */
  async function withoutPages(name: string) {
    const companyId = await companyToDiscover(testDb, name);
    const user = await seedSystemUser(testDb);

    return { userId: user.id, companyId };
  }

  it("finds the company's page and reads it at once", async () => {
    // The Acme site leads to a Lever board.
    const { userId, companyId } = await withoutPages("Acme");

    expect(await check(userId, companyId)).toEqual({
      ok: true,
      search: { status: null, pages: 1 },
    });

    const [source, ...others] = await testDb.select().from(careerSources);
    expect(others).toEqual([]);
    expect(source).toMatchObject({
      companyId,
      url: "https://jobs.lever.co/leverdemo",
      lastCheckedAt: CHECKED_AT,
      lastSuccessAt: CHECKED_AT,
    });
    expect(await vacancyCount(source.id)).toBe(LEVER_BOARD_SIZE);
  });

  it("says why there is still nothing to read", async () => {
    // Initech has only a page of its own, which no parser reads.
    const { userId, companyId } = await withoutPages("Initech");

    expect(await check(userId, companyId)).toEqual({
      ok: true,
      search: { status: "unsupported" },
    });

    expect(await testDb.select().from(careerSources)).toEqual([]);
    const [company] = await testDb.select().from(companies);
    expect(company.discoveryStatus).toBe("unsupported");
  });

  it("refuses while Find new pages is running", async () => {
    // The company is among the ones being searched - a second search would only
    // send the same requests again.
    const { userId, companyId } = await withoutPages("Acme");
    await task(testDb, { kind: "discover", companyId });

    expect(await check(userId, companyId)).toEqual({
      ok: false,
      reason: "search-running",
    });
    expect(await testDb.select().from(careerSources)).toEqual([]);
  });

  it("reads tracked pages also while Find new pages is running", async () => {
    const { companyId: searched } = await withoutPages("Acme");
    await task(testDb, { kind: "discover", companyId: searched });
    const { userId, companyId, sourceIds } = await companyWith({
      url: "job-boards.greenhouse.io/discord",
    });

    expect(await check(userId, companyId)).toEqual({ ok: true, search: null });
    expect(await vacancyCount(sourceIds[0])).toBe(DISCORD_BOARD_SIZE);
  });

  it("refuses while the user's general check is running", async () => {
    const { userId, companyId } = await withoutPages("Acme");
    await testDb.insert(checkRuns).values({ userId, startedAt: CHECKED_AT });

    expect(await check(userId, companyId)).toEqual({
      ok: false,
      reason: "check-running",
    });
    expect(await testDb.select().from(careerSources)).toEqual([]);
  });

  it("finds no company when it is deleted during the search", async () => {
    const { userId, companyId } = await withoutPages("Acme");

    const result = await checkCompany(testDb, clientDeleting(companyId), {
      userId,
      companyId,
      checkedAt: CHECKED_AT,
    });

    expect(result).toEqual({ ok: false, reason: "not-found" });
    expect(await testDb.select().from(careerSources)).toEqual([]);
  });
});
