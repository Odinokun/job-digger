/**
 * What the Vercel build does before `next build`: whether it applies the
 * migrations, and over which connection (src/server/db/README.md, "Migrations on
 * Neon"; task 7.14).
 */

export interface VercelBuildPlan {
  /** The direct Neon connection for `drizzle-kit migrate`; `null` - no migrations. */
  migrationUrl: string | null;
}

/**
 * Only a production build migrates: a preview must not change the production
 * database (task 7.15). A production build without a usable connection stops
 * instead of deploying code the database is not ready for.
 *
 * Errors never include the connection string: the build log is not a place for
 * a password.
 */
export function planVercelBuild(
  env: Readonly<Record<string, string | undefined>>,
): VercelBuildPlan {
  // The build runs only on Vercel (vercel.json). Without `VERCEL` the project
  // has the system variables off: the app would then start the background loops
  // and leave sign-in off, and this build would skip the migrations.
  if (!env.VERCEL) {
    throw new Error(
      'VERCEL is not set: turn on "Enable access to System Environment Variables" in the project settings',
    );
  }

  if (env.VERCEL_ENV !== "production") return { migrationUrl: null };

  const url = env.MIGRATION_DATABASE_URL?.trim() ?? "";
  if (url === "") {
    throw new Error(
      "MIGRATION_DATABASE_URL is not set: a production build applies the migrations first",
    );
  }

  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error("MIGRATION_DATABASE_URL is not a valid connection string");
  }

  // Neon's pooled host has `-pooler` after the endpoint id. PgBouncer in
  // transaction mode keeps no session state, and migrations need the direct one.
  if (host.split(".")[0].endsWith("-pooler")) {
    throw new Error(
      "MIGRATION_DATABASE_URL is the pooled connection: migrations need the direct one",
    );
  }

  return { migrationUrl: url };
}
