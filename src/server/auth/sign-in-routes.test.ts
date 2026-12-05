import { describe, expect, it, vi } from "vitest";

import type { AuthConfig } from "./auth-config.ts";
import type { PendingSignIn } from "./google.ts";
import {
  CALLBACK_PATH,
  handleGoogleCallback,
  handleGoogleStart,
  PENDING_COOKIE,
  SESSION_COOKIE,
} from "./sign-in-routes.ts";

const origin = "https://digger.example.com";
/** Where Next says the request came to: not trusted for the addresses. */
const requestOrigin = "http://localhost:3000";
const now = new Date("2026-12-05T10:00:00Z");
const config: AuthConfig = {
  origin: "https://digger.example.com",
  clientId: "client-id",
  clientSecret: "client-secret",
  allowedEmails: new Set(["author@example.com"]),
};
const pending: PendingSignIn = {
  verifier: "the-verifier",
  state: "the-state",
  nonce: "the-nonce",
};

function setCookies(response: Response): string[] {
  return response.headers.getSetCookie();
}

function pendingCookieValue(value: PendingSignIn): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function callbackRequest(cookie?: string): Request {
  return new Request(
    `${requestOrigin}${CALLBACK_PATH}?code=c&state=the-state`,
    {
      headers: cookie ? { cookie } : {},
    },
  );
}

function callbackDeps(
  overrides: Partial<Parameters<typeof handleGoogleCallback>[1]> = {},
) {
  return {
    config,
    now,
    finish: vi.fn(async () => "author@example.com"),
    signIn: vi.fn(async () => ({
      token: "session-token",
      expiresAt: new Date("2027-01-04T10:00:00Z"),
    })),
    ...overrides,
  };
}

describe("handleGoogleStart", () => {
  it("answers 404 where sign-in is off", async () => {
    const response = await handleGoogleStart({
      config: null,
    });

    expect(response.status).toBe(404);
  });

  it("sends the browser to Google and keeps the pending values in a short cookie", async () => {
    const response = await handleGoogleStart({
      config,
    });

    expect(response.status).toBe(303);
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.searchParams.get("redirect_uri")).toBe(
      `${origin}${CALLBACK_PATH}`,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");

    const [cookie] = setCookies(response);
    expect(cookie).toMatch(new RegExp(`^${PENDING_COOKIE}=`));
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=600");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");

    const value = cookie!.split(";")[0]!.slice(PENDING_COOKIE.length + 1);
    const saved = JSON.parse(
      Buffer.from(value, "base64url").toString(),
    ) as PendingSignIn;
    expect(saved.state).toBe(location.searchParams.get("state"));
  });
});

describe("handleGoogleCallback", () => {
  const withPending = `${PENDING_COOKIE}=${pendingCookieValue(pending)}`;

  it("answers 404 where sign-in is off", async () => {
    const deps = callbackDeps({ config: null });
    const response = await handleGoogleCallback(
      callbackRequest(withPending),
      deps,
    );

    expect(response.status).toBe(404);
    expect(deps.finish).not.toHaveBeenCalled();
  });

  it("signs in an allowed email and sets the session cookie", async () => {
    const deps = callbackDeps();
    const response = await handleGoogleCallback(
      callbackRequest(withPending),
      deps,
    );

    expect(deps.finish).toHaveBeenCalledWith({
      config,
      redirectUri: `${origin}${CALLBACK_PATH}`,
      currentUrl: new URL(
        `${requestOrigin}${CALLBACK_PATH}?code=c&state=the-state`,
      ),
      pending,
    });
    expect(deps.signIn).toHaveBeenCalledWith({
      email: "author@example.com",
      now,
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${origin}/`);

    const cookies = setCookies(response);
    const session = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
    expect(session).toMatch(new RegExp(`^${SESSION_COOKIE}=session-token;`));
    expect(session).toContain("Expires=Mon, 04 Jan 2027 10:00:00 GMT");
    expect(session).toContain("HttpOnly");
    expect(session).toContain("Secure");
    expect(session).toContain("SameSite=Lax");
    expect(cookies).toContainEqual(
      expect.stringMatching(new RegExp(`^${PENDING_COOKIE}=;.*Max-Age=0`)),
    );
  });

  it("refuses an email that is not on the allow-list", async () => {
    const deps = callbackDeps({
      finish: vi.fn(async () => "stranger@example.com"),
    });
    const response = await handleGoogleCallback(
      callbackRequest(withPending),
      deps,
    );

    expect(response.headers.get("location")).toBe(
      `${origin}/sign-in?error=denied`,
    );
    expect(deps.signIn).not.toHaveBeenCalled();
    expect(
      setCookies(response).some((c) => c.startsWith(`${SESSION_COOKIE}=`)),
    ).toBe(false);
  });

  it.each([
    ["no pending cookie", undefined],
    ["a broken pending cookie", `${PENDING_COOKIE}=not-json`],
  ])("fails with %s, without asking Google", async (_, cookie) => {
    const deps = callbackDeps();
    const response = await handleGoogleCallback(callbackRequest(cookie), deps);

    expect(response.headers.get("location")).toBe(
      `${origin}/sign-in?error=failed`,
    );
    expect(deps.finish).not.toHaveBeenCalled();
  });

  it("fails when Google's answer does not check out", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = callbackDeps({
      finish: vi.fn(async () => {
        throw new Error("state mismatch");
      }),
    });
    const response = await handleGoogleCallback(
      callbackRequest(withPending),
      deps,
    );

    expect(response.headers.get("location")).toBe(
      `${origin}/sign-in?error=failed`,
    );
    expect(deps.signIn).not.toHaveBeenCalled();
    expect(setCookies(response)).toContainEqual(
      expect.stringMatching(new RegExp(`^${PENDING_COOKIE}=;.*Max-Age=0`)),
    );
    error.mockRestore();
  });
});
