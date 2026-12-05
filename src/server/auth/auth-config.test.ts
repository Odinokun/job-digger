import { describe, expect, it } from "vitest";

import { isAllowedEmail, isSignInOn, readAuthConfig } from "./auth-config.ts";

const vercel = {
  VERCEL: "1",
  VERCEL_PROJECT_PRODUCTION_URL: "digger.example.com",
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  AUTH_ALLOWED_EMAILS: "author@example.com",
};

describe("isSignInOn", () => {
  it("is on only on Vercel", () => {
    expect(isSignInOn({ VERCEL: "1" })).toBe(true);
    expect(isSignInOn({})).toBe(false);
    expect(isSignInOn({ VERCEL: "" })).toBe(false);
  });
});

describe("readAuthConfig", () => {
  it("turns sign-in off outside Vercel", () => {
    expect(readAuthConfig({})).toBeNull();
    expect(readAuthConfig({ ...vercel, VERCEL: undefined })).toBeNull();
  });

  it("reads the Google client and the allow-list on Vercel", () => {
    const config = readAuthConfig({
      ...vercel,
      AUTH_ALLOWED_EMAILS: " Author@Example.com , friend@example.com,, ",
    });

    expect(config).toEqual({
      origin: "https://digger.example.com",
      clientId: "client-id",
      clientSecret: "client-secret",
      allowedEmails: new Set(["author@example.com", "friend@example.com"]),
    });
  });

  it.each([
    "VERCEL_PROJECT_PRODUCTION_URL",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "AUTH_ALLOWED_EMAILS",
  ])("stops on Vercel without %s", (name) => {
    expect(() => readAuthConfig({ ...vercel, [name]: "" })).toThrow(name);
    expect(() => readAuthConfig({ ...vercel, [name]: " , " })).toThrow(name);
  });

  it("refuses an allow-list entry that is not an email, without echoing the list", () => {
    let message = "";
    try {
      readAuthConfig({
        ...vercel,
        AUTH_ALLOWED_EMAILS: "author@example.com, secret-name",
      });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain("AUTH_ALLOWED_EMAILS");
    expect(message).not.toContain("secret-name");
  });
});

describe("isAllowedEmail", () => {
  const config = readAuthConfig(vercel)!;

  it("allows a listed email in any case", () => {
    expect(isAllowedEmail(config, "author@example.com")).toBe(true);
    expect(isAllowedEmail(config, "AUTHOR@example.com")).toBe(true);
  });

  it("refuses an email that is not listed", () => {
    expect(isAllowedEmail(config, "stranger@example.com")).toBe(false);
    expect(isAllowedEmail(config, "")).toBe(false);
  });
});
