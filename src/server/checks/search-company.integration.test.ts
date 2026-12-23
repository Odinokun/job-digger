import { fileURLToPath } from "node:url";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { careerSources, companies } from "../db/schema.ts";
import { testDb } from "../db/testing/test-db.ts";
import { createHttpClient } from "../http/client.ts";
import type { HostLimiter } from "../http/host-limiter.ts";
import { startFakeWeb, type FakeWeb } from "../http/testing/fake-web.ts";
import { companyToDiscover } from "../queue/test-fixtures.ts";
import {
  savePageSearch,
  searchCompanyPages,
  type PageSearch,
  type SearchedCompany,
} from "./search-company.ts";

/** Request scheduling is not checked here - it has its own tests. */
const noLimits: HostLimiter = { run: (_host, work) => work() };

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

/** What is added and which status is set: `queue/discover-task.integration.test.ts`. */
describe("savePageSearch", () => {
  /** Acme's site leads to a Lever board (src/server/http/testing/README.md). */
  async function acme(): Promise<SearchedCompany> {
    const companyId = await companyToDiscover(testDb, "Acme");
    const [company] = await testDb
      .select()
      .from(companies)
      .where(eq(companies.id, companyId));

    return company;
  }

  function search(company: SearchedCompany) {
    return searchCompanyPages(
      testDb,
      createHttpClient({
        fakeOrigin: fakeWeb.origin,
        limiter: noLimits,
        sleep: async () => {},
        timeoutMs: 1000,
      }),
      company,
    );
  }

  function save(company: SearchedCompany, found: PageSearch) {
    return testDb.transaction((tx) => savePageSearch(tx, company, found));
  }

  it("adds a page once when two searches of the company end together", async () => {
    // Check now in two browser tabs, or Check now and Find new pages: neither
    // search sees the page the other one is about to save.
    const company = await acme();
    const [first, second] = [await search(company), await search(company)];
    // Warm up the pool: otherwise the first save finishes while the second is
    // still connecting - and there is no race.
    await Promise.all([
      testDb.execute(sql`select pg_sleep(0.05)`),
      testDb.execute(sql`select pg_sleep(0.05)`),
    ]);

    const saved = await Promise.all([
      save(company, first),
      save(company, second),
    ]);

    expect(saved).toEqual([true, true]);
    expect(
      await testDb.select({ url: careerSources.url }).from(careerSources),
    ).toEqual([{ url: "https://jobs.lever.co/leverdemo" }]);
  });

  it("writes nothing when the company was deleted during the search", async () => {
    const company = await acme();
    const found = await search(company);
    await testDb.delete(companies).where(eq(companies.id, company.id));

    expect(await save(company, found)).toBe(false);
    expect(await testDb.select().from(careerSources)).toEqual([]);
  });
});
