/**
 * A backup of the online Neon database into the `BACKUP_DIR` folder (task 7.06):
 *
 * - `npm run db:backup:neon` makes a backup now;
 * - with `--if-due`, only if the last one is older than a day: the daily job
 *   runs it this way (`src/server/autostart/launch-agent.ts`).
 *
 * `pg_dump` comes from the `postgres` image in a throwaway container
 * (`neon.ts`), so its version matches the server and no new dependency is needed.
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

const backupDir = parseBackupDir(process.env.BACKUP_DIR);

if (backupDir === null) {
  console.warn("BACKUP_DIR is not set, database backup skipped");
} else {
  await backUp(backupDir, { onlyIfDue: process.argv.includes("--if-due") });
}

async function backUp(
  dir: string,
  { onlyIfDue }: { onlyIfDue: boolean },
): Promise<void> {
  // `.env.neon` is parsed rather than loaded: `.env` gives `BACKUP_DIR`, and
  // both files define `DATABASE_URL`.
  const url = neonDirectUrl(parseEnv(readFileSync(".env.neon", "utf8")));
  // File names start with this, so other dumps in the folder are left alone.
  const name = `neon-${decodeURIComponent(new URL(url).pathname.slice(1))}`;
  const now = new Date();
  const existing = await readdir(dir).catch((error: unknown) => {
    throw new Error(`BACKUP_DIR "${dir}" is not a readable folder`, {
      cause: error,
    });
  });

  if (onlyIfDue && !isBackupDue(latestBackupAt(name, existing), now)) {
    return;
  }

  const target = path.join(dir, backupFileName(name, now));
  const partial = `${target}.partial`;

  try {
    await dump(url, partial);
    await rename(partial, target);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }

  console.log("Database backup:", target);

  for (const old of backupsToDelete(
    name,
    await readdir(dir),
    BACKUPS_TO_KEEP,
  )) {
    await rm(path.join(dir, old));
  }
}

/** `pg_dump` in the custom format (`-Fc`), which `pg_restore` reads. */
async function dump(url: string, file: string): Promise<void> {
  const child = spawn("docker", neonDockerArgs("pg_dump", ["-Fc"]), {
    stdio: ["ignore", "pipe", "inherit"],
    env: neonDockerEnv(url),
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
