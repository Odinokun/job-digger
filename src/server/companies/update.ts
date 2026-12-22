import { and, eq, inArray } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import {
  prepareCareerSource,
  type PreparedCareerSource,
} from "../../lib/companies/career-source.ts";
import { detectPlatform } from "../../lib/companies/platform.ts";
import {
  absoluteCompanyUrl,
  normalizeCompanyUrl,
  type UrlRefusalReason,
} from "../../lib/companies/url.ts";
import { careerSources, companies } from "../db/schema.ts";
import type { NewCareerSource } from "./add.ts";
import {
  findCompanyUrlConflict,
  type ConflictingCompany,
} from "./duplicates.ts";
import { applyOwnPageRecipe } from "./own-page.ts";
import { withPagePlatform, type PagePlatforms } from "./page-platform.ts";
import {
  findCompanyWithSource,
  type CompanyWithSource,
} from "./source-duplicates.ts";

/** What the user changed in the Edit modal. */
export type UpdateCompanyInput = {
  userId: string;
  companyId: string;
  /** The new company name. */
  name: string;
  /**
   * The main site from the modal field. Required, as in Add company (task
   * company-site-required). `undefined` means the site does not change.
   */
  url?: string;
  /** Sources marked for deletion. The change applies on Save. */
  removeSourceIds?: string[];
  /**
   * Labels of existing sources: source id → the label from the field. An empty
   * label means "remove the label", not "leave it": the form sends every field.
   */
  sourceLabels?: Record<string, string>;
  /**
   * New lists of own pages: source id → the prefix of the vacancy links (task
   * change-list-placement). Only the pages whose list was changed are here.
   */
  sourceLists?: Record<string, string>;
  /**
   * New career pages entered by hand, the rows of the modal's list (task
   * career-pages-multi-add) - for example, three filters of one mozilla.org
   * page (card 2.16). A blank row is skipped, the same page in two rows is
   * added once, and a refusal names the row by its index in this list.
   */
  addSources?: NewCareerSource[];
  /** Platforms recognised by page content (`platformsByPage`, task 5.13). */
  pagePlatforms?: PagePlatforms;
};

/**
 * How editing ended.
 *
 * `not-found` covers both a missing company and someone else's: the answer is
 * the same, because otherwise it would hint that such a row exists in the database.
 */
export type UpdateCompanyResult =
  | { ok: true }
  | { ok: false; problem: "name-required" }
  | { ok: false; problem: "not-found" }
  /** The site is empty or unusable - as in `addCompany`. */
  | { ok: false; problem: "company-url"; reason: UrlRefusalReason }
  /** Another company of the user already has this site. */
  | { ok: false; problem: "already-added"; company: ConflictingCompany }
  /** `index` in the three refusals below is the row of `addSources`. */
  | {
      ok: false;
      problem: "source-url";
      reason: UrlRefusalReason;
      index: number;
    }
  | { ok: false; problem: "source-duplicate"; index: number }
  /**
   * This source already belongs to another company of the same user. Apart from
   * `source-duplicate`: there the page is already in this very company and
   * visible in the list above, while here we have to name who has it (card 2.17).
   */
  | {
      ok: false;
      problem: "source-taken";
      company: CompanyWithSource;
      index: number;
    };

/**
 * Renames the company, relabels and deletes its career sources, and adds a new one.
 *
 * All in one transaction: otherwise a broken name could leave sources already
 * deleted. Vacancies of a deleted source, favorites included, go with it:
 * `vacancies.source_id` is `on delete cascade` (`server/db/schema.ts`).
 *
 * The new source's address is checked **before** the transaction, as in
 * `addCompany`: a refusal then does not do half the work - no rename, no deletions.
 */
export async function updateCompany(
  db: NodePgDatabase,
  {
    userId,
    companyId,
    name,
    url,
    removeSourceIds = [],
    sourceLabels = {},
    sourceLists = {},
    addSources = [],
    pagePlatforms,
  }: UpdateCompanyInput,
): Promise<UpdateCompanyResult> {
  const trimmedName = name.trim();

  if (trimmedName === "") {
    return { ok: false, problem: "name-required" };
  }

  // The site is checked before the transaction, like the new source: a refusal
  // does not do half the work. An exact match with another company's site is a
  // refusal; the company's own unchanged site is not a conflict. "Same domain"
  // gives no warning here: this edits an existing company, not a new card.
  let site: { url: string; normalizedUrl: string } | null = null;

  if (url !== undefined) {
    const normalized = normalizeCompanyUrl(url);

    if (!normalized.ok) {
      return { ok: false, problem: "company-url", reason: normalized.reason };
    }

    const conflict = await findCompanyUrlConflict(db, {
      userId,
      normalizedUrl: normalized.url,
    });

    if (conflict.kind === "exact" && conflict.company.id !== companyId) {
      return { ok: false, problem: "already-added", company: conflict.company };
    }

    site = {
      url: absoluteCompanyUrl(url.trim()),
      normalizedUrl: normalized.url,
    };
  }

  const newSources: (PreparedCareerSource & { index: number })[] = [];
  const typedRows = addSources
    .map((row, index) => ({ ...row, index }))
    .filter((row) => row.url.trim() !== "");

  if (typedRows.length > 0) {
    const kept = await keptSourceUrls(db, {
      userId,
      companyId,
      removeSourceIds,
    });

    for (const row of typedRows) {
      // The same page in an earlier row is no refusal: it is simply added once,
      // as in `addCompany`. Only a page the company keeps is a duplicate.
      const repeat = prepareCareerSource({
        url: row.url,
        existingUrls: newSources.map((source) => source.url),
      });

      if (!repeat.ok && repeat.problem === "duplicate") {
        continue;
      }

      const prepared = prepareCareerSource({
        url: row.url,
        label: row.label,
        existingUrls: kept,
      });

      if (!prepared.ok) {
        return prepared.problem === "url"
          ? {
              ok: false,
              problem: "source-url",
              reason: prepared.reason,
              index: row.index,
            }
          : { ok: false, problem: "source-duplicate", index: row.index };
      }

      newSources.push({
        ...withPagePlatform(prepared, pagePlatforms),
        index: row.index,
      });
    }
  }

  return db.transaction(async (tx) => {
    // Pages of other companies are looked for before the first write: a refusal
    // returns from the callback, which commits, so there must be nothing to
    // commit yet - no rename, and none of the earlier rows of the list.
    for (const newSource of newSources) {
      const taken = await findCompanyWithSource(tx, {
        userId,
        normalizedUrl: newSource.normalizedUrl,
        exceptCompanyId: companyId,
      });

      if (taken) {
        return {
          ok: false,
          problem: "source-taken",
          company: taken,
          index: newSource.index,
        };
      }
    }

    // The name is updated with a condition on the user, and that condition also
    // checks access: someone else's row will not update and returns nothing.
    const [updated] = await tx
      .update(companies)
      .set(
        site === null ? { name: trimmedName } : { name: trimmedName, ...site },
      )
      .where(and(eq(companies.id, companyId), eq(companies.userId, userId)))
      .returning({ id: companies.id });

    if (!updated) {
      return { ok: false, problem: "not-found" };
    }

    if (removeSourceIds.length > 0) {
      // The condition on `companyId` is required: source ids come from the
      // client, so without it a source of another company could be deleted.
      await tx
        .delete(careerSources)
        .where(
          and(
            eq(careerSources.companyId, companyId),
            inArray(careerSources.id, removeSourceIds),
          ),
        );
    }

    // Labels of existing sources. There are as many queries as fields in the
    // modal: a company has only a few sources, so one `UPDATE ... CASE` is not
    // worth it. `company_id` in the condition is required - ids come from the client.
    for (const [sourceId, label] of Object.entries(sourceLabels)) {
      const trimmed = label.trim();

      await tx
        .update(careerSources)
        .set({ label: trimmed === "" ? null : trimmed })
        .where(
          and(
            eq(careerSources.companyId, companyId),
            eq(careerSources.id, sourceId),
          ),
        );
    }

    // A refusal is skipped, like a label of a foreign source: the form offers
    // only lists of this company's own pages, so nothing here is for the user
    // to fix.
    for (const [sourceId, prefix] of Object.entries(sourceLists)) {
      await applyOwnPageRecipe(tx, { userId, companyId, sourceId, prefix });
    }

    await redetectPlatforms(tx, companyId);

    for (const newSource of newSources) {
      await tx.insert(careerSources).values({
        companyId,
        url: newSource.url,
        normalizedUrl: newSource.normalizedUrl,
        label: newSource.label,
        platform: newSource.platform,
        isTracked: newSource.isTracked,
      });
    }

    const left = await tx
      .select({ id: careerSources.id })
      .from(careerSources)
      .where(eq(careerSources.companyId, companyId))
      .limit(1);

    // Without sources the company ends up in Not tracked, and the previous search
    // status no longer describes it: "not checked" is truer than "not found"
    // (card 2.05).
    if (left.length === 0) {
      await tx
        .update(companies)
        .set({ discoveryStatus: "not_checked" })
        .where(eq(companies.id, companyId));
    }

    return { ok: true };
  });
}

/**
 * Gives the company's `unsupported` sources the platform their address names
 * now (task redetect-platform-on-save). The platform is stored when a page is
 * added, so a page saved before its parser existed would stay unread forever.
 *
 * Only by address: recognising by page content (`platformsByPage`) would fetch
 * someone else's site on every Save. A recognised source is tracked, and its
 * Link only mark goes, since that mark exists only for `unsupported`.
 */
async function redetectPlatforms(
  db: NodePgDatabase,
  companyId: string,
): Promise<void> {
  const unread = await db
    .select({
      id: careerSources.id,
      normalizedUrl: careerSources.normalizedUrl,
    })
    .from(careerSources)
    .where(
      and(
        eq(careerSources.companyId, companyId),
        eq(careerSources.platform, "unsupported"),
      ),
    );

  for (const source of unread) {
    const platform = detectPlatform(source.normalizedUrl);

    if (platform === "unsupported") {
      continue;
    }

    await db
      .update(careerSources)
      .set({ platform, isTracked: true, isReferenceOnly: false })
      .where(eq(careerSources.id, source.id));
  }
}

/**
 * The source addresses the company must keep after this Save.
 *
 * Those marked for deletion are left out: otherwise replacing an address with
 * the same one would run into a source that will be gone after Save.
 *
 * The query goes through `companies` with a condition on the user: without it
 * the answer "such a source already exists" would tell about someone else's company.
 */
async function keptSourceUrls(
  db: NodePgDatabase,
  {
    userId,
    companyId,
    removeSourceIds,
  }: { userId: string; companyId: string; removeSourceIds: string[] },
): Promise<string[]> {
  const rows = await db
    .select({ id: careerSources.id, url: careerSources.url })
    .from(careerSources)
    .innerJoin(companies, eq(careerSources.companyId, companies.id))
    .where(and(eq(companies.id, companyId), eq(companies.userId, userId)));

  return rows
    .filter((row) => !removeSourceIds.includes(row.id))
    .map((row) => row.url);
}
