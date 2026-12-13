import { describe, expect, it } from "vitest";

import {
  companiesHref,
  compareCompanyRows,
  compareRecentCompanyRows,
  isTrackedCompany,
  matchesCompanyFilters,
  matchesCompanySearch,
  notReadSourceCount,
  parseCompaniesFilters,
  parseCompaniesSort,
  parseCompaniesTab,
  type CompanyListItem,
  type CompanySource,
} from "./company-list";

describe("parseCompaniesTab", () => {
  it("reads the Not tracked tab", () => {
    expect(parseCompaniesTab("not-tracked")).toBe("not-tracked");
  });

  it("reads the Needs attention tab", () => {
    expect(parseCompaniesTab("attention")).toBe("attention");
  });

  it("reads the All tab", () => {
    expect(parseCompaniesTab("all")).toBe("all");
  });

  it("falls back to Tracked for anything else", () => {
    // The value comes from the address or a Server Action argument, so it can be
    // anything: the default tab is better than an error.
    expect(parseCompaniesTab("tracked")).toBe("tracked");
    expect(parseCompaniesTab(undefined)).toBe("tracked");
    expect(parseCompaniesTab("Tracked")).toBe("tracked");
    expect(parseCompaniesTab(["not-tracked"])).toBe("tracked");
    expect(parseCompaniesTab(42)).toBe("tracked");
  });
});

describe("parseCompaniesSort", () => {
  it("reads the recently added order", () => {
    expect(parseCompaniesSort("recent")).toBe("recent");
  });

  it("falls back to the order by name for anything else", () => {
    // The value comes from a cookie or a Server Action argument.
    expect(parseCompaniesSort("name")).toBe("name");
    expect(parseCompaniesSort(undefined)).toBe("name");
    expect(parseCompaniesSort("Recent")).toBe("name");
    expect(parseCompaniesSort(["recent"])).toBe("name");
  });
});

describe("matchesCompanySearch", () => {
  // The same rule as in the list query (src/server/companies/list.ts): a row added
  // or changed during a search stays in the shown list only if the server would
  // find it too.
  it("matches a name that contains the query, in any case", () => {
    expect(matchesCompanySearch("Black Acorn", "aC")).toBe(true);
  });

  it("does not match a name without the query", () => {
    expect(matchesCompanySearch("Bosch", "acme")).toBe(false);
  });

  it("matches every name for an empty or blank query", () => {
    expect(matchesCompanySearch("Bosch", "")).toBe(true);
    expect(matchesCompanySearch("Bosch", "  ")).toBe(true);
  });

  it("ignores spaces around the query", () => {
    expect(matchesCompanySearch("Acme", " acme ")).toBe(true);
  });
});

describe("parseCompaniesFilters", () => {
  it("reads several filters from the address", () => {
    expect(parseCompaniesFilters("link-only,errors")).toEqual([
      "link-only",
      "errors",
    ]);
  });

  it("reads a list, as a Server Action gets it", () => {
    expect(parseCompaniesFilters(["unsupported"])).toEqual(["unsupported"]);
  });

  it("gives every filter once and always in the same order", () => {
    expect(parseCompaniesFilters("errors,link-only,errors")).toEqual([
      "link-only",
      "errors",
    ]);
  });

  it("leaves out anything unknown", () => {
    expect(parseCompaniesFilters("errors,hacked")).toEqual(["errors"]);
    expect(parseCompaniesFilters([42, null, "errors"])).toEqual(["errors"]);
    expect(parseCompaniesFilters(undefined)).toEqual([]);
    expect(parseCompaniesFilters({})).toEqual([]);
  });
});

describe("companiesHref", () => {
  it("leaves out everything that is the default", () => {
    expect(companiesHref({ tab: "tracked", query: " ", filters: [] })).toBe(
      "/companies",
    );
  });

  it("keeps the tab, the search and the filters", () => {
    expect(
      companiesHref({
        tab: "not-tracked",
        query: " R&D ",
        filters: ["link-only", "errors"],
      }),
    ).toBe("/companies?tab=not-tracked&q=R%26D&filter=link-only,errors");
  });
});

describe("compareCompanyRows", () => {
  const row = (
    name: string,
    id: string,
    addedAt = "2026-11-01T10:00:00.000000Z",
  ): CompanyListItem => ({
    id,
    name,
    url: `https://${name.toLowerCase()}.com`,
    discoveryStatus: "not_checked",
    sources: [],
    vacancies: { total: 0, favorites: 0 },
    lastCheckedAt: null,
    addedAt,
  });

  it("puts the newest company first in the recently added order", () => {
    const sorted = [
      row("Acme", "a", "2026-11-01T10:00:00.000001Z"),
      row("Bosch", "b", "2026-11-01T10:00:00.000003Z"),
      row("Cisco", "c", "2026-11-01T10:00:00.000002Z"),
    ].sort(compareRecentCompanyRows);

    expect(sorted.map((company) => company.name)).toEqual([
      "Bosch",
      "Cisco",
      "Acme",
    ]);
  });

  it("orders companies added at the same moment by name, then by id", () => {
    const sorted = [row("Zeta", "a"), row("Acme", "c"), row("Acme", "b")].sort(
      compareRecentCompanyRows,
    );

    expect(sorted.map((company) => company.id)).toEqual(["b", "c", "a"]);
  });

  it("orders by name the way the database does", () => {
    const sorted = [row("Zeta", "c"), row("acme", "a"), row("Bosch", "b")].sort(
      compareCompanyRows,
    );

    expect(sorted.map((company) => company.name)).toEqual([
      "acme",
      "Bosch",
      "Zeta",
    ]);
  });

  it("falls back to the id when names match", () => {
    const sorted = [row("Acme", "b"), row("Acme", "a")].sort(
      compareCompanyRows,
    );

    expect(sorted.map((company) => company.id)).toEqual(["a", "b"]);
  });
});

describe("company sources", () => {
  const source = (overrides: Partial<CompanySource>): CompanySource => ({
    id: "s",
    url: "https://boards.greenhouse.io/acme",
    label: null,
    platform: "greenhouse",
    isTracked: true,
    isReferenceOnly: false,
    lastCheck: null,
    lastSuccessAt: null,
    lastError: null,
    isChecking: false,
    openVacancies: 0,
    ...overrides,
  });
  const unsupported = source({
    url: "https://acme.com/careers",
    platform: "unsupported",
    isTracked: false,
  });

  // The Needs attention tab mixes both lists, so the company itself, not the tab,
  // decides the card's actions (Check now or Find pages).
  it("calls a company tracked when any of its sources is tracked", () => {
    expect(isTrackedCompany([unsupported, source({})])).toBe(true);
    expect(isTrackedCompany([unsupported])).toBe(false);
    expect(isTrackedCompany([])).toBe(false);
  });

  it("counts the pages we cannot read", () => {
    expect(notReadSourceCount([source({}), unsupported, unsupported])).toBe(2);
    expect(notReadSourceCount([source({})])).toBe(0);
  });

  it("does not count a page marked as reference only", () => {
    // Task 6.17: the person decided this page is only a link.
    const reference = { ...unsupported, isReferenceOnly: true };

    expect(notReadSourceCount([unsupported, reference])).toBe(1);
  });

  // The same rules as in the list query (src/server/companies/list.ts).
  describe("matchesCompanyFilters", () => {
    const linkOnly = { ...unsupported, isReferenceOnly: true };
    const failed = source({ lastCheck: "failed" });

    it("matches everything without filters", () => {
      expect(matchesCompanyFilters([], [])).toBe(true);
    });

    it("finds a page marked as link only", () => {
      expect(matchesCompanyFilters([linkOnly], ["link-only"])).toBe(true);
      expect(matchesCompanyFilters([unsupported], ["link-only"])).toBe(false);
    });

    it("ignores the mark on a page that is read now", () => {
      const nowRead = { ...linkOnly, platform: "own_page" as const };

      expect(matchesCompanyFilters([nowRead], ["link-only"])).toBe(false);
    });

    it("finds a tracked source whose last check failed", () => {
      expect(matchesCompanyFilters([failed], ["errors"])).toBe(true);
      expect(
        matchesCompanyFilters([{ ...failed, isTracked: false }], ["errors"]),
      ).toBe(false);
      expect(
        matchesCompanyFilters([source({ lastCheck: "ok" })], ["errors"]),
      ).toBe(false);
    });

    it("finds an unsupported page that is not marked as link only", () => {
      expect(matchesCompanyFilters([unsupported], ["unsupported"])).toBe(true);
      expect(matchesCompanyFilters([linkOnly], ["unsupported"])).toBe(false);
    });

    it("needs every filter, each met by any of the sources", () => {
      expect(
        matchesCompanyFilters([failed, linkOnly], ["link-only", "errors"]),
      ).toBe(true);
      expect(matchesCompanyFilters([failed], ["link-only", "errors"])).toBe(
        false,
      );
    });
  });
});
