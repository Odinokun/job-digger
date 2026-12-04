/**
 * The queue handler call on Vercel: `POST /api/queue` answers at once and drains
 * the queue after the response; whoever queues tasks calls it with `kickQueue`.
 * The rules are in the README.md next to this file, "Draining on Vercel".
 */
import { refuseWithoutSecret } from "../checks/schedule-call.ts";
import type { DrainResult } from "./drain.ts";

export const QUEUE_ROUTE = "/api/queue";

export interface QueueCallOptions {
  /** `process.env.SCHEDULE_SECRET` - the same secret as the schedule call. */
  rawSecret: string | undefined;
  /** The local background loop runs the queue here (`shouldRunBackgroundLoops`). */
  loopsRunning: boolean;
  /** Runs work after the response is sent: `after` from `next/server`. */
  defer: (work: () => Promise<void>) => void;
  drain: () => Promise<DrainResult>;
  /** Starts the next handler: `kickQueue` on the given origin. */
  kick: (origin: string) => Promise<void>;
}

export async function handleQueueCall(
  request: Request,
  { rawSecret, loopsRunning, defer, drain, kick }: QueueCallOptions,
): Promise<Response> {
  // Two handlers in one process would double the load on sites.
  if (loopsRunning) {
    return Response.json(
      { error: "not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const refused = refuseWithoutSecret(request, rawSecret);
  if (refused !== null) return refused;

  // Our own origin, not `VERCEL_URL`: Standard Protection closes the generated
  // `*.vercel.app` address, but not the production domain.
  const { origin } = new URL(request.url);

  defer(async () => {
    try {
      if ((await drain()) === "more") await kick(origin);
    } catch (error) {
      console.error("Check queue handler failed", error);
    }
  });

  return Response.json(
    { ok: true },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}

export interface KickQueueInput {
  /** The app's own origin, e.g. `https://jobs.example.com`. */
  origin: string;
  rawSecret: string | undefined;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

/**
 * Starts a queue handler. Without the secret the queue route is off (locally the
 * background loop runs the queue), so there is nothing to call. A failure is
 * logged, not thrown: the tasks stay queued, and the hourly schedule call starts
 * a handler anyway.
 */
export async function kickQueue({
  origin,
  rawSecret,
  fetch: fetchQueue = fetch,
}: KickQueueInput): Promise<void> {
  const secret = rawSecret?.trim() ?? "";
  if (secret === "") return;

  try {
    const response = await fetchQueue(`${origin}${QUEUE_ROUTE}`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      cache: "no-store",
    });
    if (!response.ok) {
      console.error(`Queue handler call refused: ${response.status}`);
    }
  } catch (error) {
    console.error("Queue handler call failed", error);
  }
}
