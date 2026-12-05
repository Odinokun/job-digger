import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { SYSTEM_USER_EMAIL, users } from "./schema.ts";

export type User = typeof users.$inferSelect;

/**
 * Creates the system user if it does not exist yet and returns its row.
 *
 * The database is passed as an argument rather than taken from client.ts: this
 * way the same function works on the development database (`npm run db:seed`)
 * and on the test database.
 *
 * Running it several times is safe: `on conflict do nothing` instead of a plain
 * insert, because email has a unique index.
 */
export async function seedSystemUser(db: NodePgDatabase): Promise<User> {
  await db
    .insert(users)
    .values({ email: SYSTEM_USER_EMAIL })
    .onConflictDoNothing();

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, SYSTEM_USER_EMAIL));

  if (!user) {
    throw new Error("System user is missing right after seeding");
  }

  return user;
}

/**
 * The user the local version runs as.
 *
 * Read-only: pages call this on every view, and a database write on a GET is
 * not what a view is expected to do. Filling the database is `npm run db:seed`.
 */
export async function getSystemUser(db: NodePgDatabase): Promise<User> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, SYSTEM_USER_EMAIL));

  if (!user) {
    throw new Error("System user is missing: run npm run db:seed");
  }

  return user;
}

/**
 * Hands the system user's data to the author once online (task 7.13): the row
 * gets the author's email, and every `user_id` stays where it is.
 *
 * Run once, after the data moves to Neon and before the author's first sign-in:
 * sign-in finds the user by email in lower case, and creates a new, empty one
 * if there is none. So the email is stored the same way, and an existing row
 * with it is a refusal rather than a second owner of the same address.
 */
export async function renameSystemUser(
  db: NodePgDatabase,
  email: string,
): Promise<User> {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(normalized)) {
    throw new Error("The new name of the system user must be an email");
  }

  const [taken] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalized));
  if (taken) {
    throw new Error(
      "A user with this email already exists: it signed in before the rename",
    );
  }

  const [renamed] = await db
    .update(users)
    .set({ email: normalized })
    .where(eq(users.email, SYSTEM_USER_EMAIL))
    .returning();
  if (!renamed) {
    throw new Error("System user is missing: nothing to rename");
  }

  return renamed;
}
