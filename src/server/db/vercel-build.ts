/**
 * The Vercel build command (`buildCommand` in vercel.json): a production build
 * applies the migrations first, then builds the app (src/server/db/README.md,
 * "Migrations on Neon"). A helper script, never imported into the app.
 */
import { spawnSync } from "node:child_process";

import { planVercelBuild } from "./vercel-build-plan.ts";

const { migrationUrl } = planVercelBuild(process.env);

if (migrationUrl === null) {
  console.log("Not a production build: no migrations");
} else {
  // drizzle.config.ts reads DATABASE_URL; only this child process gets the
  // direct connection, the build below keeps the app's own.
  run("npm", ["run", "db:migrate"], { DATABASE_URL: migrationUrl });
}

run("npm", ["run", "build"]);

function run(
  command: string,
  args: string[],
  env: Record<string, string> = {},
): void {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: { ...process.env, ...env },
  });

  // A failed migration stops the build: the deployment never goes live with
  // code the database is not ready for.
  if (result.status !== 0) process.exit(result.status ?? 1);
}
