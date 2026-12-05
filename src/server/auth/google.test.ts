import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import type { AuthConfig } from "./auth-config.ts";
import {
  finishGoogleSignIn,
  type GoogleSignInStart,
  startGoogleSignIn,
} from "./google.ts";

const config: AuthConfig = {
  origin: "https://digger.example.com",
  clientId: "client-id",
  clientSecret: "client-secret",
  allowedEmails: new Set(["author@example.com"]),
};
const redirectUri = "https://digger.example.com/auth/google/callback";

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** The signature is not checked (README, "Google"), so any bytes do. */
function idToken(claims: Record<string, unknown>): string {
  const now = Math.floor(Date.now() / 1000);
  return [
    base64url({ alg: "RS256", typ: "JWT" }),
    base64url({
      iss: "https://accounts.google.com",
      aud: config.clientId,
      sub: "1234567890",
      iat: now,
      exp: now + 3600,
      email: "Author@Example.com",
      email_verified: true,
      ...claims,
    }),
    "c2lnbmF0dXJl",
  ].join(".");
}

function tokenEndpoint(id_token: string) {
  return vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () =>
      Response.json({
        access_token: "access-token",
        token_type: "Bearer",
        expires_in: 3599,
        id_token,
      }),
  );
}

function callbackUrl(params: Record<string, string>): URL {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url;
}

async function finish(
  started: GoogleSignInStart,
  params: Record<string, string>,
  fetch: (url: string, init: RequestInit) => Promise<Response>,
) {
  return finishGoogleSignIn({
    config,
    redirectUri,
    currentUrl: callbackUrl(params),
    pending: started.pending,
    fetch,
  });
}

describe("startGoogleSignIn", () => {
  it("builds the Google authorization URL with PKCE, state and nonce", async () => {
    const { url, pending } = await startGoogleSignIn({
      clientId: config.clientId,
      redirectUri,
    });

    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client-id",
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email",
      code_challenge: createHash("sha256")
        .update(pending.verifier)
        .digest("base64url"),
      code_challenge_method: "S256",
      state: pending.state,
      nonce: pending.nonce,
    });
  });

  it("makes new random values for every sign-in", async () => {
    const first = await startGoogleSignIn({ clientId: "a", redirectUri });
    const second = await startGoogleSignIn({ clientId: "a", redirectUri });

    expect(second.pending.verifier).not.toBe(first.pending.verifier);
    expect(second.pending.state).not.toBe(first.pending.state);
    expect(second.pending.nonce).not.toBe(first.pending.nonce);
  });
});

describe("finishGoogleSignIn", () => {
  it("exchanges the code and returns the verified email", async () => {
    const started = await startGoogleSignIn({
      clientId: config.clientId,
      redirectUri,
    });
    const fetch = tokenEndpoint(idToken({ nonce: started.pending.nonce }));

    const email = await finish(
      started,
      { code: "the-code", state: started.pending.state },
      fetch,
    );

    expect(email).toBe("author@example.com");
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const body = new URLSearchParams(String(init.body));
    expect(body.get("code")).toBe("the-code");
    expect(body.get("code_verifier")).toBe(started.pending.verifier);
    expect(body.get("redirect_uri")).toBe(redirectUri);
    expect(body.get("client_secret")).toBe("client-secret");
  });

  it('accepts email_verified as the string "true", as in Google\'s docs sample', async () => {
    const started = await startGoogleSignIn({
      clientId: config.clientId,
      redirectUri,
    });
    const fetch = tokenEndpoint(
      idToken({ nonce: started.pending.nonce, email_verified: "true" }),
    );

    await expect(
      finish(
        started,
        { code: "the-code", state: started.pending.state },
        fetch,
      ),
    ).resolves.toBe("author@example.com");
  });

  it("stops on another state before calling Google", async () => {
    const started = await startGoogleSignIn({
      clientId: config.clientId,
      redirectUri,
    });
    const fetch = tokenEndpoint(idToken({ nonce: started.pending.nonce }));

    await expect(
      finish(started, { code: "the-code", state: "forged" }, fetch),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stops when Google returns an error, such as a cancelled sign-in", async () => {
    const started = await startGoogleSignIn({
      clientId: config.clientId,
      redirectUri,
    });
    const fetch = tokenEndpoint(idToken({ nonce: started.pending.nonce }));

    await expect(
      finish(
        started,
        { error: "access_denied", state: started.pending.state },
        fetch,
      ),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["another nonce", { nonce: "forged" }],
    ["another audience", { aud: "someone-else" }],
    ["another issuer", { iss: "https://evil.example.com" }],
    ["an unverified email", { email_verified: false }],
    ["no email", { email: undefined }],
  ])("refuses an ID token with %s", async (_, claims) => {
    const started = await startGoogleSignIn({
      clientId: config.clientId,
      redirectUri,
    });
    const fetch = tokenEndpoint(
      idToken({ nonce: started.pending.nonce, ...claims }),
    );

    await expect(
      finish(
        started,
        { code: "the-code", state: started.pending.state },
        fetch,
      ),
    ).rejects.toThrow();
  });
});
