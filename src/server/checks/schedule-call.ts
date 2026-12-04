/**
 * The schedule call from outside: GitHub Actions calls `POST /api/schedule` once
 * an hour with a secret (src/server/checks/README.md, "Schedule call"; task 7.02).
 */
import { createHash, timingSafeEqual } from "node:crypto";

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

export interface ScheduleCallOptions {
  /** `process.env.SCHEDULE_SECRET`. */
  rawSecret: string | undefined;
  /** One pass of the schedule over all users (`runAutoChecks`). */
  runPass: () => Promise<void>;
}

/**
 * Answers the schedule call. There is no origin check: the caller is not a
 * browser but GitHub Actions, and the secret is what protects the route. A page
 * on another site does not know it and cannot add `Authorization` without CORS,
 * which this route never allows.
 */
export async function handleScheduleCall(
  request: Request,
  { rawSecret, runPass }: ScheduleCallOptions,
): Promise<Response> {
  const refused = refuseWithoutSecret(request, rawSecret);
  if (refused !== null) return refused;

  await runPass();

  return Response.json({ ok: true }, { headers: NO_STORE });
}

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * The guard shared by the routes GitHub Actions and the app call with
 * `SCHEDULE_SECRET` (`/api/schedule`, `/api/queue`): 404 while the secret is not
 * set, 401 without it in `Authorization`, `null` when the call may go on.
 */
export function refuseWithoutSecret(
  request: Request,
  rawSecret: string | undefined,
): Response | null {
  const secret = parseScheduleSecret(rawSecret);

  if (secret === null) {
    return Response.json(
      { error: "not found" },
      { status: 404, headers: NO_STORE },
    );
  }

  if (!hasSecret(request.headers.get("authorization"), secret)) {
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  return null;
}

/**
 * `Authorization: Bearer <secret>`, compared in constant time. Both sides are
 * hashed first: `timingSafeEqual` needs equal lengths, and comparing the lengths
 * themselves would tell how long the secret is.
 */
function hasSecret(authorization: string | null, secret: string): boolean {
  const prefix = "Bearer ";
  if (authorization === null || !authorization.startsWith(prefix)) {
    return false;
  }

  return timingSafeEqual(
    sha256(authorization.slice(prefix.length)),
    sha256(secret),
  );
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
