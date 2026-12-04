import { randomUUID } from "node:crypto";

import { after } from "next/server";

import { shouldRunBackgroundLoops } from "@/server/background-loops";
import { getDb } from "@/server/db/client";
import { httpClient } from "@/server/http/http-client";
import { drainQueue } from "@/server/queue/drain";
import { parseParallelChecks } from "@/server/queue/parallel-checks";
import { handleQueueCall, kickQueue } from "@/server/queue/queue-call";

/**
 * The work in `after()` counts against the same limit
 * (https://vercel.com/docs/functions/configuring-functions/duration). 300 s is
 * the Hobby maximum; `drainQueue` stops at 4.5 minutes.
 */
export const maxDuration = 300;

/**
 * The queue handler on Vercel (src/server/queue/README.md, "Draining on
 * Vercel"). Off where the local loop runs the queue and without
 * `SCHEDULE_SECRET`.
 */
export async function POST(request: Request): Promise<Response> {
  const rawSecret = process.env.SCHEDULE_SECRET;

  return handleQueueCall(request, {
    rawSecret,
    loopsRunning: shouldRunBackgroundLoops(process.env),
    defer: after,
    drain: () =>
      drainQueue({
        db: getDb(),
        client: httpClient,
        maxRunning: parseParallelChecks(process.env.PARALLEL_SOURCE_CHECKS),
        holder: randomUUID(),
      }),
    kick: (origin) => kickQueue({ origin, rawSecret }),
  });
}
