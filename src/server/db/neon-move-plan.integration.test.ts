import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  appTableNames,
  EXISTING_TABLES_QUERY,
  rowCountQuery,
} from "./neon-move-plan.ts";
import { seedSystemUser } from "./system-user.ts";
import { testDb } from "./testing/test-db.ts";

describe("the move's queries on a real database", () => {
  it("counts the rows of every app table", async () => {
    await seedSystemUser(testDb);

    const result = await testDb.execute<{ "?column?": string; count: string }>(
      sql.raw(rowCountQuery(appTableNames())),
    );
    const counts = Object.fromEntries(
      result.rows.map((row) => [row["?column?"], Number(row.count)]),
    );

    expect(Object.keys(counts).sort()).toEqual(appTableNames());
    expect(counts.users).toBe(1);
    expect(counts.companies).toBe(0);
  });

  it("sees the tables of a migrated database, the migration history included", async () => {
    const result = await testDb.execute<{ "?column?": string }>(
      sql.raw(EXISTING_TABLES_QUERY),
    );
    const tables = result.rows.map((row) => row["?column?"]);

    expect(tables).toContain("public.users");
    expect(tables).toContain("drizzle.__drizzle_migrations");
  });
});
