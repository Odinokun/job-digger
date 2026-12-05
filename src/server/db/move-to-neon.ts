/**
 * Moves the working database to Neon, once, on the day of the move (task 7.06):
 * `npm run db:move-to-neon` in the work clone. The steps around it are in
 * README.md next to this file, "Moving the data to Neon".
 *
 * 1. Refuses unless the Neon database is empty.
 * 2. `pg_dump -Fc` of the local `DATABASE_URL` database, piped into
 *    `pg_restore --no-owner --no-acl --single-transaction` on Neon: Neon's
 *    roles cannot take over the local owner, the local role does not exist
 *    there, and a failed restore leaves nothing behind
 *    (https://neon.com/docs/import/migrate-from-postgres).
 * 3. Compares the row count of every table on both sides.
 *
 * The local side runs in the `job-digger-db` container, like `backup.ts`; the
 * Neon side in a throwaway one (`neon.ts`). `.env.neon` is parsed here instead
 * of loaded with `--env-file`: both files define `DATABASE_URL`. A helper
 * script, never imported into the app.
 */
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { neonDirectUrl, neonDockerArgs, neonDockerEnv } from "./neon.ts";
import {
  appTableNames,
  assertEmptyTarget,
  EXISTING_TABLES_QUERY,
  parseRowCounts,
  rowCountMismatches,
  rowCountQuery,
} from "./neon-move-plan.ts";

/** `container_name` in `docker-compose.yml`. */
const CONTAINER = "job-digger-db";

const neonUrl = neonDirectUrl(parseEnv(readFileSync(".env.neon", "utf8")));
const local = localDatabase(process.env.DATABASE_URL);

assertEmptyTarget(neonPsql(EXISTING_TABLES_QUERY));
console.log("Neon is empty. Moving", local.database, "...");

await dumpIntoNeon();

const query = rowCountQuery(appTableNames());
const localCounts = parseRowCounts(localPsql(query));
const mismatches = rowCountMismatches(
  localCounts,
  parseRowCounts(neonPsql(query)),
);
if (mismatches.length > 0) {
  throw new Error(`Row counts differ after the move: ${mismatches.join("; ")}`);
}

console.log("Moved. Rows per table, the same on both sides:", localCounts);

function localDatabase(databaseUrl: string | undefined): {
  user: string;
  database: string;
} {
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");
  const url = new URL(databaseUrl);
  return {
    user: decodeURIComponent(url.username),
    database: decodeURIComponent(url.pathname.slice(1)),
  };
}

function localPsql(sql: string): string {
  return execFileSync(
    "docker",
    [
      "exec",
      CONTAINER,
      "psql",
      "-U",
      local.user,
      "-d",
      local.database,
      "-tA",
      "-c",
      sql,
    ],
    { encoding: "utf8" },
  );
}

function neonPsql(sql: string): string {
  return execFileSync("docker", neonDockerArgs("psql", ["-tA", "-c", sql]), {
    encoding: "utf8",
    env: neonDockerEnv(neonUrl),
  });
}

async function dumpIntoNeon(): Promise<void> {
  const dump = spawn(
    "docker",
    ["exec", CONTAINER, "pg_dump", "-U", local.user, "-Fc", local.database],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const restore = spawn(
    "docker",
    neonDockerArgs("pg_restore", [
      "--no-owner",
      "--no-acl",
      "--single-transaction",
    ]),
    { stdio: ["pipe", "inherit", "inherit"], env: neonDockerEnv(neonUrl) },
  );
  dump.stdout.pipe(restore.stdin);

  const [dumpCode, restoreCode] = await Promise.all([
    exitCode(dump),
    exitCode(restore),
  ]);
  if (dumpCode !== 0) throw new Error(`pg_dump exited with code ${dumpCode}`);
  if (restoreCode !== 0) {
    throw new Error(`pg_restore exited with code ${restoreCode}`);
  }
}

function exitCode(child: ReturnType<typeof spawn>): Promise<number | null> {
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
}
