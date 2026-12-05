/**
 * A backup of the `DATABASE_URL` database into the `BACKUP_DIR` folder (task 6.09).
 *
 * - `npm run db:backup` makes a backup now; `npm run app:update` does it this way
 *   before migrations;
 * - `npm run app` runs it with `--if-due`: only if the last backup is older than a day;
 * - `--neon` backs up the Neon database instead (`npm run db:backup:neon`, task
 *   7.06), into the same folder with the `neon-` prefix.
 *
 * `pg_dump` comes from the `postgres` image through `docker exec`, so its version
 * matches the server and no new dependency is needed. No password is needed:
 * inside the container the connection is local, as in `npm run db:psql`.
 *
 * The backup is written to `.partial` and renamed only on success - an aborted
 * backup does not count as fresh and does not push out real ones. The folder is
 * not created: a typo in `BACKUP_DIR` has to be an error, not a new folder.
 * A helper script, never imported into the app.
 */
import { spawn } from "node:child_process";
import { createWriteStream, readFileSync } from "node:fs";
import { readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { parseEnv } from "node:util";

import {
  BACKUPS_TO_KEEP,
  backupFileName,
  backupsToDelete,
  isBackupDue,
  latestBackupAt,
  parseBackupDir,
} from "./backup-plan.ts";
import { neonDirectUrl, neonDockerArgs, neonDockerEnv } from "./neon.ts";

/** `container_name` in `docker-compose.yml`. */
const CONTAINER = "job-digger-db";

/** Which database to dump and how. */
interface Source {
  /** The file name prefix: the database name, `neon-` in front for Neon. */
  name: string;
  /** The `docker` arguments that write a `pg_dump -Fc` archive to stdout. */
  dockerArgs: string[];
  env?: NodeJS.ProcessEnv;
}

const backupDir = parseBackupDir(process.env.BACKUP_DIR);

if (backupDir === null) {
  console.warn("BACKUP_DIR is not set, database backup skipped");
} else {
  const source = process.argv.includes("--neon") ? neonSource() : localSource();
  await backUp(backupDir, source, {
    onlyIfDue: process.argv.includes("--if-due"),
  });
}

/** The `DATABASE_URL` database, through the local container. */
function localSource(): Source {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set");
  }

  const url = new URL(databaseUrl);
  const user = decodeURIComponent(url.username);
  const database = decodeURIComponent(url.pathname.slice(1));

  return {
    name: database,
    dockerArgs: ["exec", CONTAINER, "pg_dump", "-U", user, "-Fc", database],
  };
}

/**
 * The Neon database (`npm run db:backup:neon`, task 7.06), through the direct
 * connection from `.env.neon` in a throwaway container (`neon.ts`). `.env.neon`
 * is parsed rather than loaded: `.env` gives `BACKUP_DIR`, and both files
 * define `DATABASE_URL`.
 */
function neonSource(): Source {
  const url = neonDirectUrl(parseEnv(readFileSync(".env.neon", "utf8")));
  const database = decodeURIComponent(new URL(url).pathname.slice(1));

  return {
    name: `neon-${database}`,
    dockerArgs: neonDockerArgs("pg_dump", ["-Fc"]),
    env: neonDockerEnv(url),
  };
}

async function backUp(
  dir: string,
  source: Source,
  { onlyIfDue }: { onlyIfDue: boolean },
): Promise<void> {
  const database = source.name;
  const now = new Date();
  const existing = await readdir(dir).catch((error: unknown) => {
    throw new Error(`BACKUP_DIR "${dir}" is not a readable folder`, {
      cause: error,
    });
  });

  if (onlyIfDue && !isBackupDue(latestBackupAt(database, existing), now)) {
    return;
  }

  const target = path.join(dir, backupFileName(database, now));
  const partial = `${target}.partial`;

  try {
    await dump(source, partial);
    await rename(partial, target);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }

  console.log("Database backup:", target);

  for (const old of backupsToDelete(
    database,
    await readdir(dir),
    BACKUPS_TO_KEEP,
  )) {
    await rm(path.join(dir, old));
  }
}

/** `pg_dump` in the custom format (`-Fc`), which `pg_restore` reads. */
async function dump(source: Source, file: string): Promise<void> {
  const child = spawn("docker", source.dockerArgs, {
    stdio: ["ignore", "pipe", "inherit"],
    env: source.env ?? process.env,
  });
  const exitCode = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });

  const [, code] = await Promise.all([
    pipeline(child.stdout, createWriteStream(file)),
    exitCode,
  ]);

  if (code !== 0) {
    throw new Error(`pg_dump exited with code ${code}`);
  }
}
