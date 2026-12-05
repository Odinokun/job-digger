import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { sessions, users } from "../db/schema.ts";
import { testDb } from "../db/testing/test-db.ts";
import type { AuthConfig } from "./auth-config.ts";
import {
  findSessionUser,
  SESSION_TTL_MS,
  signIn,
  signOut,
} from "./sessions.ts";

const now = new Date("2026-12-05T10:00:00Z");

const config: AuthConfig = {
  origin: "https://digger.example.com",
  clientId: "client-id",
  clientSecret: "client-secret",
  allowedEmails: new Set(["author@example.com"]),
};

function later(ms: number): Date {
  return new Date(now.getTime() + ms);
}

describe("signIn", () => {
  it("creates the user on the first sign-in and a session for 30 days", async () => {
    const { token, expiresAt } = await signIn(testDb, {
      email: "Author@Example.com",
      now,
    });

    const [user] = await testDb.select().from(users);
    expect(user?.email).toBe("author@example.com");
    expect(expiresAt).toEqual(later(SESSION_TTL_MS));
    expect(SESSION_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);

    const [session] = await testDb.select().from(sessions);
    expect(session?.userId).toBe(user?.id);
    expect(session?.expiresAt).toEqual(expiresAt);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("stores a hash of the token, never the token", async () => {
    const { token } = await signIn(testDb, {
      email: "author@example.com",
      now,
    });

    const [session] = await testDb.select().from(sessions);
    expect(session?.id).not.toBe(token);
    expect(session?.id).toBe(
      createHash("sha256").update(token).digest("base64url"),
    );
  });

  it("keeps one user for repeated sign-ins and drops its expired sessions", async () => {
    const first = await signIn(testDb, { email: "author@example.com", now });
    const second = await signIn(testDb, {
      email: "author@example.com",
      now: later(SESSION_TTL_MS + 1),
    });

    expect(await testDb.select().from(users)).toHaveLength(1);
    expect(second.token).not.toBe(first.token);
    expect(await testDb.select().from(sessions)).toHaveLength(1);
  });
});

describe("findSessionUser", () => {
  it("returns the user of a live session", async () => {
    const { token } = await signIn(testDb, {
      email: "author@example.com",
      now,
    });

    const user = await findSessionUser(testDb, {
      token,
      now: later(1000),
      config,
    });

    expect(user?.email).toBe("author@example.com");
  });

  it("returns null for an unknown or empty token", async () => {
    await signIn(testDb, { email: "author@example.com", now });

    expect(
      await findSessionUser(testDb, { token: "unknown", now, config }),
    ).toBeNull();
    expect(
      await findSessionUser(testDb, { token: "", now, config }),
    ).toBeNull();
  });

  it("returns null once the session has expired", async () => {
    const { token } = await signIn(testDb, {
      email: "author@example.com",
      now,
    });

    expect(
      await findSessionUser(testDb, {
        token,
        now: later(SESSION_TTL_MS),
        config,
      }),
    ).toBeNull();
  });

  it("returns null as soon as the email leaves the allow-list", async () => {
    const { token } = await signIn(testDb, {
      email: "author@example.com",
      now,
    });

    const user = await findSessionUser(testDb, {
      token,
      now,
      config: { ...config, allowedEmails: new Set(["friend@example.com"]) },
    });

    expect(user).toBeNull();
  });
});

describe("signOut", () => {
  it("removes the session and leaves the others", async () => {
    const mine = await signIn(testDb, { email: "author@example.com", now });
    const other = await signIn(testDb, { email: "author@example.com", now });

    await signOut(testDb, mine.token);

    expect(
      await findSessionUser(testDb, { token: mine.token, now, config }),
    ).toBeNull();
    expect(
      await findSessionUser(testDb, { token: other.token, now, config }),
    ).not.toBeNull();
  });
});
