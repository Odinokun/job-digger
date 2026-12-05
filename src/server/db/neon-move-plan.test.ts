import { describe, expect, it } from "vitest";

import {
  appTableNames,
  assertEmptyTarget,
  parseRowCounts,
  rowCountMismatches,
  rowCountQuery,
} from "./neon-move-plan.ts";

describe("appTableNames", () => {
  it("lists every table of the schema, so a new table is counted without editing the move", () => {
    expect(appTableNames()).toEqual([
      "career_sources",
      "check_runs",
      "check_tasks",
      "companies",
      "queue_leases",
      "sessions",
      "settings",
      "users",
      "vacancies",
    ]);
  });
});

describe("rowCountQuery", () => {
  it("counts every table in one query, one row per table", () => {
    expect(rowCountQuery(["users", "companies"])).toBe(
      `select 'users', count(*) from "users" union all select 'companies', count(*) from "companies"`,
    );
  });
});

describe("parseRowCounts", () => {
  it("reads psql's unaligned tuples-only output", () => {
    expect(parseRowCounts("users|1\ncompanies|42\n")).toEqual({
      users: 1,
      companies: 42,
    });
  });
});

describe("rowCountMismatches", () => {
  it("is empty when Neon has the same rows as the local database", () => {
    expect(
      rowCountMismatches(
        { users: 1, vacancies: 90 },
        { users: 1, vacancies: 90 },
      ),
    ).toEqual([]);
  });

  it("names every table that differs, a missing one included", () => {
    expect(
      rowCountMismatches({ users: 1, vacancies: 90 }, { users: 1 }),
    ).toEqual(["vacancies: 90 local, 0 on Neon"]);
  });
});

describe("assertEmptyTarget", () => {
  it("lets an empty Neon database through", () => {
    expect(() => assertEmptyTarget("\n")).not.toThrow();
  });

  it("refuses a database that already has tables, instead of mixing two sets of data", () => {
    expect(() =>
      assertEmptyTarget("public.users\ndrizzle.__drizzle_migrations\n"),
    ).toThrow(/public\.users, drizzle\.__drizzle_migrations/);
  });
});
