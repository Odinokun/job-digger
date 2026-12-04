import { runAutoChecks } from "@/server/checks/auto-check";
import { handleScheduleCall } from "@/server/checks/schedule-call";
import { getDb } from "@/server/db/client";

/**
 * The schedule called from outside: on Vercel there is no server loop, so
 * GitHub Actions calls this route once an hour (src/server/checks/README.md,
 * "Schedule call"). Off without `SCHEDULE_SECRET`. A POST, because it queues
 * checks: a GET could be fired by a link preview or a prefetch.
 */
export async function POST(request: Request): Promise<Response> {
  return handleScheduleCall(request, {
    rawSecret: process.env.SCHEDULE_SECRET,
    // No startup check: on Vercel a function start says nothing about the app
    // being opened.
    runPass: () =>
      runAutoChecks(getDb(), { now: new Date(), isStartup: false }),
  });
}
