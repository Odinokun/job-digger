/**
 * Sign-in sessions in the database. The rules are in the README.md next to this
 * file, "Sessions".
 */
import { createHash, randomBytes } from "node:crypto";

import { and, eq, gt, lte } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { sessions, users } from "../db/schema.ts";
import type { User } from "../db/system-user.ts";
import { type AuthConfig, isAllowedEmail } from "./auth-config.ts";

/** A session lives 30 days from the sign-in, then Google is asked again. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface SignedIn {
  /** Goes into the cookie only; the database keeps its hash. */
  token: string;
  expiresAt: Date;
}

/**
 * Creates the user on the first sign-in and a new session. The email must
 * already be checked against the allow-list.
 */
export async function signIn(
  db: NodePgDatabase,
  { email, now }: { email: string; now: Date },
): Promise<SignedIn> {
  const normalized = email.toLowerCase();

  await db.insert(users).values({ email: normalized }).onConflictDoNothing();
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalized));
  if (!user) throw new Error("User is missing right after sign-in");

  await db
    .delete(sessions)
    .where(and(eq(sessions.userId, user.id), lte(sessions.expiresAt, now)));

  // 32 random bytes: as long as the SHA-256 that stands for it in the table.
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db
    .insert(sessions)
    .values({ id: hashToken(token), userId: user.id, expiresAt });

  return { token, expiresAt };
}

/**
 * The user of a live session whose email is still on the allow-list, or null.
 * Called on every request, so removing an email from ENV takes effect at once.
 */
export async function findSessionUser(
  db: NodePgDatabase,
  { token, now, config }: { token: string; now: Date; config: AuthConfig },
): Promise<User | null> {
  if (token === "") return null;

  const [row] = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, now)));

  if (!row || !isAllowedEmail(config, row.user.email)) return null;
  return row.user;
}

export async function signOut(
  db: NodePgDatabase,
  token: string,
): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}
