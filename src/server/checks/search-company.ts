/**
 * The career page search for one company without a page to read. The queue runs it
 * for Find new pages (`queue/discover-task.ts`), and Check now for the company of
 * one card (`check-company.ts`). The rules of what is added are in
 * src/server/discovery/README.md, "What Find new pages adds".
 */
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { knownAtsName } from "../../lib/companies/known-ats.ts";
import type { CareerPlatform } from "../../lib/companies/platform.ts";
import { normalizeCompanyUrl } from "../../lib/companies/url.ts";
import type { PagePlatforms } from "../companies/page-platform.ts";
import { findCompaniesWithSources } from "../companies/source-duplicates.ts";
import {
  addCareerSources,
  companySources,
  recogniseSources,
} from "../companies/sources.ts";
import { companies } from "../db/schema.ts";
import { discoverCompany, type Finding } from "../discovery/discover.ts";
import {
  decideNewPages,
  type NewPagesDecision,
} from "../discovery/new-pages.ts";
import type { HttpClient } from "../http/client.ts";

/** The company whose pages are looked for. */
export interface SearchedCompany {
  id: string;
  userId: string;
  name: string;
  url: string;
}

/** What was found and what to do with it. */
export interface PageSearch {
  findings: Finding[];
  decision: NewPagesDecision;
}

/**
 * Looks for the company's pages and decides what to do with them. Writes nothing:
 * other sites answer for seconds, and a transaction must not wait for them.
 */
export async function searchCompanyPages(
  db: NodePgDatabase,
  client: HttpClient,
  company: SearchedCompany,
): Promise<PageSearch> {
  const { findings, siteFailed } = await discoverCompany(
    { siteUrl: company.url, name: company.name },
    client,
  );
  const owners = await findCompaniesWithSources(db, {
    userId: company.userId,
    urls: findings.map((finding) => finding.url),
  });
  const taken = new Set<string>();
  const owned = new Set<string>();
  for (const [url, owner] of owners) {
    (owner.id === company.id ? owned : taken).add(url);
  }
  // On a known ATS without a parser the finding is the link the site has now,
  // often to a vacancy. The link changes when the vacancy closes, so any saved
  // page on the same ATS stands for it.
  const savedAts = new Set(
    (await companySources(db, company.id)).map((source) =>
      knownAtsName(source.url),
    ),
  );
  for (const { url } of findings) {
    const ats = knownAtsName(url);
    if (ats !== null && savedAts.has(ats)) owned.add(url);
  }

  return {
    findings,
    decision: decideNewPages({ findings, siteFailed, taken, owned }),
  };
}

/**
 * Writes the search result: the new sources, the saved pages that can be read now
 * and the status of the Not tracked tab. The caller gives its transaction, so that
 * the first check can be queued in the same one.
 *
 * Returns `false` if the company was deleted during the search: nothing is written.
 */
export async function savePageSearch(
  tx: NodePgDatabase,
  company: SearchedCompany,
  { findings, decision }: PageSearch,
): Promise<boolean> {
  // Another search of the same company may end at the same moment: Check now in a
  // second tab, or Find new pages. The lock puts them in line, and the later one
  // sees the pages of the earlier.
  const [existing] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(eq(companies.id, company.id))
    .for("update");

  if (existing === undefined) return false;

  const owners = await findCompaniesWithSources(tx, {
    userId: company.userId,
    urls: decision.add,
  });
  const add = decision.add.filter((url) => owners.get(url)?.id !== company.id);

  if (add.length > 0) {
    const added = await addCareerSources(tx, {
      userId: company.userId,
      companyId: company.id,
      sources: add.map((url) => ({ url })),
      // The search already knows the finding's platform, including one
      // recognised by the page content (PeopleForce on the company's domain,
      // task 5.13): the address will not name it, and there is no point in
      // loading the page a second time.
      pagePlatforms: platformsOf(findings),
    });
    // Between the search and the insert another company may have taken the
    // page: an error in the transaction rolls everything back.
    if (!added.ok) {
      throw new Error(`Found pages were refused: ${added.problem}`);
    }
  }

  const readNow = platformsOf(
    findings.filter(({ url }) => decision.startReading.includes(url)),
  );
  await recogniseSources(tx, company.id, (url) => readNow.get(url));

  if (decision.status !== null) {
    await tx
      .update(companies)
      .set({ discoveryStatus: decision.status })
      .where(eq(companies.id, company.id));
  }

  return true;
}

/** Finding platforms by cleaned address - the way `addCareerSources` expects them. */
function platformsOf(findings: Finding[]): PagePlatforms {
  const platforms = new Map<string, CareerPlatform>();

  for (const finding of findings) {
    const normalized = normalizeCompanyUrl(finding.url);

    if (normalized.ok) {
      platforms.set(normalized.url, finding.platform);
    }
  }

  return platforms;
}
