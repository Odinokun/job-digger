/**
 * Check now for one company: reads all of its tracked sources and applies the
 * vacancy lifecycle. For a company with nothing to read it looks for pages first.
 * Synchronous, without the queue (task 6.13 kept it so); this check is not
 * recorded in History.
 */
import { and, eq, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { careerSources, checkRuns, companies } from "../db/schema.ts";
import type { SearchStatus } from "../discovery/new-pages.ts";
import type { HttpClient } from "../http/client.ts";
import { checkSource } from "./check-source.ts";
import { isFindingNewPages } from "./find-new-pages.ts";
import { savePageSearch, searchCompanyPages } from "./search-company.ts";

export interface CheckCompanyInput {
  userId: string;
  companyId: string;
  /** The check moment - shared by all of the company's sources. */
  checkedAt: Date;
}

/** What the page search gave to a company that had nothing to read. */
export type PageSearchResult =
  /** It has this many pages now, and they have been read. */
  | { status: null; pages: number }
  /** There is still nothing to read; the Not tracked tab shows the same status. */
  | { status: SearchStatus };

export type CheckCompanyResult =
  /** `search` is `null` when the company had tracked sources: nothing was looked for. */
  | { ok: true; search: PageSearchResult | null }
  | { ok: false; reason: "not-found" | "check-running" | "search-running" };

export async function checkCompany(
  db: NodePgDatabase,
  client: HttpClient,
  { userId, companyId, checkedAt }: CheckCompanyInput,
): Promise<CheckCompanyResult> {
  const [company] = await db
    .select({
      id: companies.id,
      userId: companies.userId,
      name: companies.name,
      url: companies.url,
    })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.userId, userId)));

  if (company === undefined) {
    return { ok: false, reason: "not-found" };
  }

  // During a general check the company is being checked anyway - we do not create
  // duplicates (src/server/checks/README.md). The button is disabled at that time,
  // and this protects against a request that arrived after the check started.
  const [activeRun] = await db
    .select({ id: checkRuns.id })
    .from(checkRuns)
    .where(and(eq(checkRuns.userId, userId), isNull(checkRuns.finishedAt)));

  if (activeRun !== undefined) {
    return { ok: false, reason: "check-running" };
  }

  if ((await readTrackedSources(db, client, companyId, checkedAt)) > 0) {
    return { ok: true, search: null };
  }

  // Find new pages goes over every company without a tracked source, this one too.
  if (await isFindingNewPages(db, userId)) {
    return { ok: false, reason: "search-running" };
  }

  const search = await searchCompanyPages(db, client, company);
  const saved = await db.transaction((tx) =>
    savePageSearch(tx, company, search),
  );

  if (!saved) {
    return { ok: false, reason: "not-found" };
  }

  const pages = await readTrackedSources(db, client, companyId, checkedAt);

  return {
    ok: true,
    search:
      pages > 0
        ? { status: null, pages }
        : // `null` here means the found page has already been removed again.
          { status: search.decision.status ?? "not_found" },
  };
}

/** Reads the company's tracked sources and returns how many there are. */
async function readTrackedSources(
  db: NodePgDatabase,
  client: HttpClient,
  companyId: string,
  checkedAt: Date,
): Promise<number> {
  const sources = await db
    .select({
      id: careerSources.id,
      url: careerSources.url,
      platform: careerSources.platform,
      vacancyLinkPrefix: careerSources.vacancyLinkPrefix,
    })
    .from(careerSources)
    .where(
      and(
        eq(careerSources.companyId, companyId),
        eq(careerSources.isTracked, true),
      ),
    );

  // Sources are read at the same time: the HTTP client itself keeps politeness
  // towards sites (two requests per host, a pause between starts), not the order here.
  await Promise.all(
    sources.map((source) => checkSource(db, client, source, checkedAt)),
  );

  return sources.length;
}
