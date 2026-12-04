import { runAutoChecks } from "@/server/checks/auto-check";
import { handleScheduleCall } from "@/server/checks/schedule-call";
import { getDb } from "@/server/db/client";
import { kickQueue } from "@/server/queue/queue-call";

/**
 * The schedule called from outside: on Vercel there is no server loop, so
 * GitHub Actions calls this route once an hour (src/server/checks/README.md,
 * "Schedule call"). Off without `SCHEDULE_SECRET`. A POST, because it queues
 * checks: a GET could be fired by a link preview or a prefetch.
 */
export async function POST(request: Request): Promise<Response> {
  const rawSecret = process.env.SCHEDULE_SECRET;

  return handleScheduleCall(request, {
    rawSecret,
    runPass: async () => {
      // No startup check: on Vercel a function start says nothing about the
      // app being opened.
      await runAutoChecks(getDb(), { now: new Date(), isStartup: false });
      // Always, not only after a new check was queued: the hourly call also
      // picks up tasks a stopped handler left behind
      // (src/server/queue/README.md, "Draining on Vercel").
      await kickQueue({ origin: new URL(request.url).origin, rawSecret });
    },
  });
}
