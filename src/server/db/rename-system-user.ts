/**
 * Hands the system user's data to the author on Neon, once (task 7.13):
 * `npm run db:rename-system-user:neon -- <author's Google email>`.
 *
 * Only for the online database: locally the app runs as the system user and
 * would no longer find it. The logic is in system-user.ts, which an integration
 * test covers.
 */
import { getDb } from "./client.ts";
import { renameSystemUser } from "./system-user.ts";

const email = process.argv[2];
if (!email) {
  console.error(
    "Usage: npm run db:rename-system-user:neon -- <author's Google email>",
  );
  process.exit(1);
}

const db = getDb();
try {
  const user = await renameSystemUser(db, email);
  console.log("System user renamed:", user.id, user.email);
} finally {
  await db.$client.end();
}
