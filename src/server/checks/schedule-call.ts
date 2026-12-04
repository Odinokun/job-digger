/**
 * The schedule call from outside: GitHub Actions calls `POST /api/schedule` once
 * an hour with a secret (src/server/checks/README.md, "Schedule call"; task 7.02).
 */

/** Shorter than this is a configuration error, not a weaker lock. */
const MIN_SECRET_LENGTH = 32;

/**
 * The `SCHEDULE_SECRET` ENV. Empty means the route is off: locally the schedule
 * runs in the server's own loop. A short value stops the request instead of
 * quietly protecting the route with a guessable secret.
 */
export function parseScheduleSecret(raw: string | undefined): string | null {
  const value = raw?.trim() ?? "";

  if (value === "") return null;

  if (value.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `SCHEDULE_SECRET must be at least ${MIN_SECRET_LENGTH} characters long`,
    );
  }

  return value;
}
