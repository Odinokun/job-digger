/**
 * The pure logic of moving the working database to Neon (task 7.06): what to
 * count, how to read psql's answer and when to refuse. The commands themselves
 * are in `move-to-neon.ts`.
 */
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";

import * as schema from "./schema.ts";

/** The app's tables, from the Drizzle schema, in alphabetical order. */
export function appTableNames(): string[] {
  return Object.values(schema)
    .filter((value) => is(value, PgTable))
    .map((table) => getTableName(table))
    .sort();
}

/**
 * Every table's exact row count in one query, for `psql -tA`: one line
 * `table|count` per table. The names come from the schema, not from input.
 */
export function rowCountQuery(tables: string[]): string {
  return tables
    .map((table) => `select '${table}', count(*) from "${table}"`)
    .join(" union all ");
}

export function parseRowCounts(output: string): Record<string, number> {
  return Object.fromEntries(
    output
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => {
        const [table, count] = line.split("|");
        return [table, Number(count)];
      }),
  );
}

/** Tables whose row count on Neon differs from the local one. */
export function rowCountMismatches(
  local: Record<string, number>,
  neon: Record<string, number>,
): string[] {
  return Object.entries(local)
    .filter(([table, count]) => (neon[table] ?? 0) !== count)
    .map(
      ([table, count]) =>
        `${table}: ${count} local, ${neon[table] ?? 0} on Neon`,
    );
}

/**
 * The user tables of a database, one `schema.table` per line. The first
 * production build migrates an empty Neon database (task 7.14), so after it
 * the move has to wait for a fresh one.
 */
export const EXISTING_TABLES_QUERY = `select table_schema || '.' || table_name from information_schema.tables where table_schema not in ('pg_catalog', 'information_schema') order by 1`;

/**
 * The move restores everything, the migration history included, into an empty
 * database: data on top of existing tables would mix two sets or fail half way.
 */
export function assertEmptyTarget(existingTablesOutput: string): void {
  const tables = existingTablesOutput
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

  if (tables.length > 0) {
    throw new Error(
      `The Neon database is not empty (${tables.join(", ")}): the move needs an empty one`,
    );
  }
}
