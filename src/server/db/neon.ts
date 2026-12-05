/**
 * Running `pg_dump` and `pg_restore` against Neon from this machine (task
 * 7.06): moving the data in and the daily backups.
 *
 * The tools come from the same `postgres` image as the local database, in a
 * throwaway container (`docker run --rm`), so their version matches the server
 * and nothing new is installed. Two details of that image shape this module:
 *
 * - It has no CA certificates, and libpq with `sslmode=verify-full` needs one
 *   to check Neon's certificate. The macOS bundle is mounted read-only instead,
 *   and the URL points libpq at it with `sslrootcert`.
 * - The URL holds a password, so it goes into the container as an environment
 *   variable, never as an argument that `ps` would show.
 *
 * Errors never include the connection string. A helper for scripts, never
 * imported into the app.
 */

/** The image of the local database in `docker-compose.yml`. */
const POSTGRES_IMAGE = "postgres:18";

/** The macOS certificate bundle (`/etc` is a link to `/private/etc`). */
const HOST_CA_FILE = "/private/etc/ssl/cert.pem";

/** Where the bundle appears inside the container. */
export const CONTAINER_CA_FILE = "/ca.pem";

/** The environment variable that carries the URL into the container. */
const URL_VARIABLE = "NEON_URL";

/** Neon's pooled host has `-pooler` after the endpoint id. */
export function isPooledNeonUrl(url: string): boolean {
  return new URL(url).hostname.split(".")[0].endsWith("-pooler");
}

/**
 * The direct Neon connection from `.env.neon`, ready for libpq. Neon's docs
 * forbid `pg_dump` over the pooled string
 * (https://neon.com/docs/import/migrate-from-postgres).
 */
export function neonDirectUrl(
  env: Readonly<Record<string, string | undefined>>,
): string {
  const value = env.MIGRATION_DATABASE_URL?.trim() ?? "";
  if (value === "") {
    throw new Error(
      "MIGRATION_DATABASE_URL is not set in .env.neon: add the direct Neon connection string",
    );
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("MIGRATION_DATABASE_URL is not a valid connection string");
  }

  if (isPooledNeonUrl(value)) {
    throw new Error(
      "MIGRATION_DATABASE_URL is the pooled connection: pg_dump and pg_restore need the direct one",
    );
  }

  url.searchParams.set("sslmode", "verify-full");
  url.searchParams.set("sslrootcert", CONTAINER_CA_FILE);
  return url.toString();
}

/**
 * `docker` arguments that run `tool` against Neon. The URL is passed through
 * the `NEON_URL` variable of the `docker` process itself (`-e NEON_URL` copies
 * it in), and the container's shell adds it as `-d`.
 */
export function neonDockerArgs(tool: string, toolArgs: string[]): string[] {
  return [
    "run",
    "--rm",
    "-i",
    "-v",
    `${HOST_CA_FILE}:${CONTAINER_CA_FILE}:ro`,
    "-e",
    URL_VARIABLE,
    POSTGRES_IMAGE,
    "sh",
    "-c",
    `exec "$0" -d "$${URL_VARIABLE}" "$@"`,
    tool,
    ...toolArgs,
  ];
}

/** The environment for the `docker` process of `neonDockerArgs`. */
export function neonDockerEnv(url: string): NodeJS.ProcessEnv {
  return { ...process.env, [URL_VARIABLE]: url };
}
