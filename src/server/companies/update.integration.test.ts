import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { careerSources, companies, users } from "../db/schema.ts";
import { seedSystemUser } from "../db/system-user.ts";
import { normalizedSourceUrl } from "../db/testing/career-source-values.ts";
import { testDb } from "../db/testing/test-db.ts";
import { listCompanies } from "./list.ts";
import { updateCompany } from "./update.ts";

/** A company with one tracked source. */
async function insertCompany(userId: string, name: string, slug = "acme") {
  const [company] = await testDb
    .insert(companies)
    .values({
      userId,
      name,
      url: `https://${slug}.com`,
      normalizedUrl: `${slug}.com`,
    })
    .returning();

  const [source] = await testDb
    .insert(careerSources)
    .values({
      companyId: company.id,
      url: `https://boards.greenhouse.io/${slug}`,
      normalizedUrl: normalizedSourceUrl(
        `https://boards.greenhouse.io/${slug}`,
      ),
      platform: "greenhouse",
    })
    .returning();

  return { company, source };
}

async function readCompany(id: string) {
  const [row] = await testDb
    .select()
    .from(companies)
    .where(eq(companies.id, id));

  return row;
}

async function readSources(companyId: string) {
  return testDb
    .select()
    .from(careerSources)
    .where(eq(careerSources.companyId, companyId));
}

describe("updateCompany", () => {
  it("renames the company", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme Corp",
    });

    expect(result).toEqual({ ok: true });
    expect((await readCompany(company.id)).name).toBe("Acme Corp");
  });

  it("trims the new name", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "  Acme Corp  ",
    });

    expect((await readCompany(company.id)).name).toBe("Acme Corp");
  });

  it("refuses an empty name and changes nothing", async () => {
    const user = await seedSystemUser(testDb);
    const { company, source } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "   ",
      removeSourceIds: [source.id],
    });

    expect(result).toEqual({ ok: false, problem: "name-required" });
    expect((await readCompany(company.id)).name).toBe("Acme");
    // The source is in place too: a refusal must not do half the work.
    expect(await readSources(company.id)).toHaveLength(1);
  });

  it("removes the asked-for sources", async () => {
    const user = await seedSystemUser(testDb);
    const { company, source } = await insertCompany(user.id, "Acme");
    const [kept] = await testDb
      .insert(careerSources)
      .values({
        companyId: company.id,
        url: "https://jobs.lever.co/acme",
        normalizedUrl: normalizedSourceUrl("https://jobs.lever.co/acme"),
        platform: "lever",
      })
      .returning();

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      removeSourceIds: [source.id],
    });

    expect(result).toEqual({ ok: true });
    expect((await readSources(company.id)).map((row) => row.id)).toEqual([
      kept.id,
    ]);
  });

  it("sends a company with no sources left to Not tracked", async () => {
    const user = await seedSystemUser(testDb);
    const { company, source } = await insertCompany(user.id, "Acme");
    // The status from the previous page search: after the sources are deleted it
    // no longer describes the company.
    await testDb
      .update(companies)
      .set({ discoveryStatus: "check_failed" })
      .where(eq(companies.id, company.id));

    await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      removeSourceIds: [source.id],
    });

    expect((await readCompany(company.id)).discoveryStatus).toBe("not_checked");

    const { items } = await listCompanies(testDb, {
      userId: user.id,
      tab: "not-tracked",
    });

    expect(items.map((listed) => listed.name)).toEqual(["Acme"]);
  });

  it("keeps the discovery status while a source is left", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");
    await testDb
      .update(companies)
      .set({ discoveryStatus: "not_found" })
      .where(eq(companies.id, company.id));

    await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme Corp",
    });

    expect((await readCompany(company.id)).discoveryStatus).toBe("not_found");
  });

  it("ignores a source id that belongs to another company", async () => {
    const user = await seedSystemUser(testDb);
    const mine = await insertCompany(user.id, "Acme", "acme");
    const other = await insertCompany(user.id, "Bosch", "bosch");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: mine.company.id,
      name: "Acme",
      removeSourceIds: [other.source.id],
    });

    expect(result).toEqual({ ok: true });
    expect(await readSources(other.company.id)).toHaveLength(1);
  });

  it("never touches another user's company", async () => {
    const owner = await seedSystemUser(testDb);
    const [stranger] = await testDb
      .insert(users)
      .values({ email: "other@job-digger.local" })
      .returning();
    const theirs = await insertCompany(stranger.id, "Bosch", "bosch");

    const result = await updateCompany(testDb, {
      userId: owner.id,
      companyId: theirs.company.id,
      name: "Renamed",
      removeSourceIds: [theirs.source.id],
    });

    expect(result).toEqual({ ok: false, problem: "not-found" });
    expect((await readCompany(theirs.company.id)).name).toBe("Bosch");
    expect(await readSources(theirs.company.id)).toHaveLength(1);
  });
});

describe("updateCompany adding a career source", () => {
  it("adds the address typed in the dialog", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      addSources: [{ url: "jobs.lever.co/acme", label: "  Europe  " }],
    });

    expect(result).toEqual({ ok: true });
    expect(await readSources(company.id)).toEqual([
      expect.objectContaining({ url: "https://boards.greenhouse.io/acme" }),
      expect.objectContaining({
        // The address is stored in absolute form, the label trimmed.
        url: "https://jobs.lever.co/acme",
        label: "Europe",
        platform: "lever",
        isTracked: true,
      }),
    ]);
  });

  it("adds every page of the list, skipping blank rows and repeats", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      addSources: [
        { url: "jobs.lever.co/acme", label: "Europe" },
        { url: "  ", label: "Ignored" },
        { url: "jobs.ashbyhq.com/acme" },
        { url: "https://jobs.lever.co/acme/", label: "Repeat" },
      ],
    });

    expect(result).toEqual({ ok: true });
    expect(
      (await readSources(company.id)).map((row) => [row.url, row.label]),
    ).toEqual([
      ["https://boards.greenhouse.io/acme", null],
      ["https://jobs.lever.co/acme", "Europe"],
      ["https://jobs.ashbyhq.com/acme", null],
    ]);
  });

  it("names the row of an unusable address and adds none of the list", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      addSources: [
        { url: "jobs.lever.co/acme" },
        { url: "" },
        { url: "не адреса" },
      ],
    });

    expect(result).toEqual({
      ok: false,
      problem: "source-url",
      reason: "not-a-url",
      index: 2,
    });
    expect(await readSources(company.id)).toHaveLength(1);
  });

  it("stores a page nothing can read without tracking it", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      addSources: [{ url: "acme.com/careers" }],
    });

    expect(await readSources(company.id)).toContainEqual(
      expect.objectContaining({
        url: "https://acme.com/careers",
        label: null,
        platform: "unsupported",
        isTracked: false,
      }),
    );
  });

  it("tracks a page its content showed to be PeopleForce (task 5.13)", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      addSources: [{ url: "jobs.acme.com/careers" }],
      pagePlatforms: new Map([["jobs.acme.com/careers", "peopleforce"]]),
    });

    expect(await readSources(company.id)).toContainEqual(
      expect.objectContaining({
        url: "https://jobs.acme.com/careers",
        platform: "peopleforce",
        isTracked: true,
      }),
    );
  });

  it("refuses an address it cannot use and changes nothing", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme Corp",
      addSources: [{ url: "ftp://acme.com/jobs" }],
    });

    expect(result).toEqual({
      ok: false,
      problem: "source-url",
      reason: "unsupported-scheme",
      index: 0,
    });
    // A refusal does not do half the work: no rename, no insert.
    expect((await readCompany(company.id)).name).toBe("Acme");
    expect(await readSources(company.id)).toHaveLength(1);
  });

  it("refuses an address the company already has", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      // The same address `insertCompany` inserted, only with www. and a slash.
      addSources: [{ url: "https://www.boards.greenhouse.io/acme/" }],
    });

    expect(result).toEqual({
      ok: false,
      problem: "source-duplicate",
      index: 0,
    });
    expect(await readSources(company.id)).toHaveLength(1);
  });

  // The real case of card 2.16: three filters of one mozilla.org page.
  it("takes an address that differs only by its query", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Mozilla", "mozilla");
    await testDb.insert(careerSources).values({
      companyId: company.id,
      url: "https://www.mozilla.org/en-US/careers/listings/?location=Remote%20Canada",
      normalizedUrl: normalizedSourceUrl(
        "https://www.mozilla.org/en-US/careers/listings/?location=Remote%20Canada",
      ),
      platform: "unsupported",
      isTracked: false,
      label: "Remote Canada",
    });

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Mozilla",
      addSources: [
        {
          url: "https://www.mozilla.org/en-US/careers/listings/?location=Remote%20US",
          label: "Remote US",
        },
      ],
    });

    expect(result).toEqual({ ok: true });
    expect(await readSources(company.id)).toHaveLength(3);
  });

  // Deletion applies before the duplicate check, otherwise replacing an address
  // with the same one would run into a source that will be gone after Save.
  it("lets one save remove a source and add the same address again", async () => {
    const user = await seedSystemUser(testDb);
    const { company, source } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      removeSourceIds: [source.id],
      addSources: [{ url: "boards.greenhouse.io/acme", label: "Global" }],
    });

    expect(result).toEqual({ ok: true });
    expect(await readSources(company.id)).toEqual([
      expect.objectContaining({
        url: "https://boards.greenhouse.io/acme",
        label: "Global",
      }),
    ]);
  });

  it("brings a company with no sources back to Tracked", async () => {
    const user = await seedSystemUser(testDb);
    const [company] = await testDb
      .insert(companies)
      .values({
        userId: user.id,
        name: "Acme",
        url: "https://acme.com",
        normalizedUrl: "acme.com",
        discoveryStatus: "not_found",
      })
      .returning();

    await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      addSources: [{ url: "boards.greenhouse.io/acme" }],
    });

    const { items } = await listCompanies(testDb, {
      userId: user.id,
      tab: "tracked",
    });

    expect(items.map((listed) => listed.name)).toEqual(["Acme"]);
    // Adding by hand does not touch the search status: there was no search anyway.
    expect((await readCompany(company.id)).discoveryStatus).toBe("not_found");
  });

  it("never adds a source to another user's company", async () => {
    const owner = await seedSystemUser(testDb);
    const [stranger] = await testDb
      .insert(users)
      .values({ email: "other@job-digger.local" })
      .returning();
    const theirs = await insertCompany(stranger.id, "Bosch", "bosch");

    const result = await updateCompany(testDb, {
      userId: owner.id,
      companyId: theirs.company.id,
      name: "Bosch",
      addSources: [{ url: "jobs.lever.co/bosch" }],
    });

    expect(result).toEqual({ ok: false, problem: "not-found" });
    expect(await readSources(theirs.company.id)).toHaveLength(1);
  });
});

describe("updateCompany labelling existing sources", () => {
  it("writes a label on a source that had none", async () => {
    const user = await seedSystemUser(testDb);
    const { company, source } = await insertCompany(user.id, "Mozilla");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Mozilla",
      sourceLabels: { [source.id]: "  Remote Canada  " },
    });

    expect(result).toEqual({ ok: true });
    expect((await readSources(company.id))[0].label).toBe("Remote Canada");
  });

  it("clears a label the user emptied", async () => {
    const user = await seedSystemUser(testDb);
    const { company, source } = await insertCompany(user.id, "Mozilla");
    await testDb
      .update(careerSources)
      .set({ label: "Remote Canada" })
      .where(eq(careerSources.id, source.id));

    await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Mozilla",
      sourceLabels: { [source.id]: "   " },
    });

    // An empty label is "no label", not an empty string in the database.
    expect((await readSources(company.id))[0].label).toBeNull();
  });

  it("never labels a source of another company", async () => {
    const user = await seedSystemUser(testDb);
    const mine = await insertCompany(user.id, "Acme", "acme");
    const other = await insertCompany(user.id, "Bosch", "bosch");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: mine.company.id,
      name: "Acme",
      sourceLabels: { [other.source.id]: "Stolen" },
    });

    expect(result).toEqual({ ok: true });
    expect((await readSources(other.company.id))[0].label).toBeNull();
  });

  it("applies renaming, labelling, removing and adding in one save", async () => {
    const user = await seedSystemUser(testDb);
    const { company, source } = await insertCompany(
      user.id,
      "Mozilla",
      "mozilla",
    );
    const [dropped] = await testDb
      .insert(careerSources)
      .values({
        companyId: company.id,
        url: "https://jobs.lever.co/mozilla",
        normalizedUrl: normalizedSourceUrl("https://jobs.lever.co/mozilla"),
        platform: "lever",
      })
      .returning();

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Mozilla Corporation",
      sourceLabels: { [source.id]: "Global" },
      removeSourceIds: [dropped.id],
      addSources: [
        {
          url: "https://www.mozilla.org/en-US/careers/listings/?location=Remote%20US",
          label: "Remote US",
        },
      ],
    });

    expect(result).toEqual({ ok: true });
    expect((await readCompany(company.id)).name).toBe("Mozilla Corporation");
    expect(
      (await readSources(company.id)).map((row) => [row.url, row.label]),
    ).toEqual([
      ["https://boards.greenhouse.io/mozilla", "Global"],
      [
        "https://www.mozilla.org/en-US/careers/listings/?location=Remote%20US",
        "Remote US",
      ],
    ]);
  });

  it("refuses a new source that already belongs to another company", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");
    const { company: other } = await insertCompany(user.id, "Bosch", "bosch");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      addSources: [
        { url: "jobs.lever.co/acme" },
        { url: "https://www.boards.greenhouse.io/bosch/" },
      ],
    });

    expect(result).toMatchObject({
      ok: false,
      problem: "source-taken",
      index: 1,
      company: { id: other.id, name: "Bosch" },
    });
    // The first row was fine, yet it is not added either: one Save, one outcome.
    expect(await readSources(company.id)).toHaveLength(1);
  });

  it("does not call its own source a page of another company", async () => {
    const user = await seedSystemUser(testDb);
    const { company, source } = await insertCompany(user.id, "Acme");

    // The company's own source is a duplicate within it, and that has its own
    // refusal. The check between companies must not fire here.
    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      addSources: [{ url: source.url }],
    });

    expect(result).toEqual({
      ok: false,
      problem: "source-duplicate",
      index: 0,
    });
  });
});

describe("updateCompany changing the list of an own page (task change-list-placement)", () => {
  const LIST = "acme.com/whitepapers/";
  const NEW_LIST = "acme.com/career/";

  /** A company page already read as a list, by the wrong links. */
  async function insertOwnPage(companyId: string) {
    const url = "https://acme.com/career";
    const [source] = await testDb
      .insert(careerSources)
      .values({
        companyId,
        url,
        normalizedUrl: normalizedSourceUrl(url),
        platform: "own_page",
        vacancyLinkPrefix: LIST,
      })
      .returning();

    return source;
  }

  async function listOf(sourceId: string) {
    const [row] = await testDb
      .select()
      .from(careerSources)
      .where(eq(careerSources.id, sourceId));

    return row.vacancyLinkPrefix;
  }

  it("saves the list chosen for a page", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");
    const page = await insertOwnPage(company.id);

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      sourceLists: { [page.id]: NEW_LIST },
    });

    expect(result).toEqual({ ok: true });
    expect(await listOf(page.id)).toBe(NEW_LIST);
  });

  it("never changes the list of another company", async () => {
    const user = await seedSystemUser(testDb);
    const mine = await insertCompany(user.id, "Acme", "acme");
    const other = await insertCompany(user.id, "Bosch", "bosch");
    const page = await insertOwnPage(other.company.id);

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: mine.company.id,
      name: "Acme",
      sourceLists: { [page.id]: NEW_LIST },
    });

    expect(result).toEqual({ ok: true });
    expect(await listOf(page.id)).toBe(LIST);
  });

  it("skips a list that is not a host and a path, and saves the rest", async () => {
    // The prefix comes from the client, as in Read as list.
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");
    const page = await insertOwnPage(company.id);

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme Corp",
      sourceLists: { [page.id]: "https://acme.com/career/" },
    });

    expect(result).toEqual({ ok: true });
    expect(await listOf(page.id)).toBe(LIST);
    expect((await readCompany(company.id)).name).toBe("Acme Corp");
  });
});

describe("updateCompany re-detecting platforms (task redetect-platform-on-save)", () => {
  /** A page saved before its platform had a parser: unread and marked Link only. */
  async function insertUnreadSource(companyId: string, url: string) {
    await testDb.insert(careerSources).values({
      companyId,
      url,
      normalizedUrl: normalizedSourceUrl(url),
      platform: "unsupported",
      isTracked: false,
      isReferenceOnly: true,
    });
  }

  it("gives an old page the platform its address names now", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Evolution");
    await insertUnreadSource(
      company.id,
      "https://careers.smartrecruiters.com/Evolution",
    );

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Evolution",
    });

    expect(result).toEqual({ ok: true });
    expect(await readSources(company.id)).toContainEqual(
      expect.objectContaining({
        url: "https://careers.smartrecruiters.com/Evolution",
        platform: "smartrecruiters",
        isTracked: true,
        isReferenceOnly: false,
      }),
    );
  });

  it("leaves a page no parser reads as it was", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");
    await insertUnreadSource(company.id, "https://acme.com/careers");

    await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
    });

    expect(await readSources(company.id)).toContainEqual(
      expect.objectContaining({
        url: "https://acme.com/careers",
        platform: "unsupported",
        isTracked: false,
        isReferenceOnly: true,
      }),
    );
  });

  it("never touches a page of another user's company", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Evolution");
    await insertUnreadSource(
      company.id,
      "https://careers.smartrecruiters.com/Evolution",
    );
    const [stranger] = await testDb
      .insert(users)
      .values({ email: "other@job-digger.local" })
      .returning();

    const result = await updateCompany(testDb, {
      userId: stranger.id,
      companyId: company.id,
      name: "Evolution",
    });

    expect(result).toEqual({ ok: false, problem: "not-found" });
    expect(await readSources(company.id)).toContainEqual(
      expect.objectContaining({ platform: "unsupported", isTracked: false }),
    );
  });
});

describe("updateCompany changing the site (task company-site-required)", () => {
  it("stores the new site in both forms", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme",
      url: "www.acme.io/en",
    });

    expect(result).toEqual({ ok: true });
    expect(await readCompany(company.id)).toMatchObject({
      url: "https://www.acme.io/en",
      normalizedUrl: "acme.io/en",
    });
  });

  it("keeps its own site without calling it a conflict", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Acme Inc",
      url: "https://acme.com/",
    });

    expect(result).toEqual({ ok: true });
    expect(await readCompany(company.id)).toMatchObject({ name: "Acme Inc" });
  });

  it("refuses an empty or unusable site and changes nothing", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");

    for (const [url, reason] of [
      ["   ", "empty"],
      ["ftp://acme.com", "unsupported-scheme"],
    ] as const) {
      const result = await updateCompany(testDb, {
        userId: user.id,
        companyId: company.id,
        name: "Renamed",
        url,
      });

      expect(result).toEqual({ ok: false, problem: "company-url", reason });
    }
    expect(await readCompany(company.id)).toMatchObject({
      name: "Acme",
      url: "https://acme.com",
    });
  });

  it("refuses the site of another company and changes nothing", async () => {
    const user = await seedSystemUser(testDb);
    const { company } = await insertCompany(user.id, "Acme");
    await insertCompany(user.id, "Globex", "globex");

    const result = await updateCompany(testDb, {
      userId: user.id,
      companyId: company.id,
      name: "Renamed",
      url: "globex.com",
    });

    expect(result).toMatchObject({
      ok: false,
      problem: "already-added",
      company: { name: "Globex" },
    });
    expect(await readCompany(company.id)).toMatchObject({
      name: "Acme",
      url: "https://acme.com",
    });
  });
});
