import { headers } from "next/headers";
import { after } from "next/server";

import { shouldRunBackgroundLoops } from "@/server/background-loops";
import { kickQueue } from "@/server/queue/queue-call";

/**
 * Starts the queue handler on Vercel once a Server Action has queued tasks
 * (src/server/queue/README.md, "Draining on Vercel"). Locally the background
 * loop runs the queue, so there is nothing to start.
 *
 * The handler's address is the `Origin` of the action request: Next has already
 * compared it with `Host` and refused the action if they differ
 * (node_modules/next/dist/docs/01-app/02-guides/data-security.md, "Allowed
 * origins"). The call goes out after the response, so the button does not wait.
 */
export async function wakeQueueAfterAction(): Promise<void> {
  if (shouldRunBackgroundLoops(process.env)) return;

  const origin = (await headers()).get("origin");
  if (origin === null) return;

  after(() => kickQueue({ origin, rawSecret: process.env.SCHEDULE_SECRET }));
}
