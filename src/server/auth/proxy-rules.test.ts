import { describe, expect, it } from "vitest";

import { proxyDecision } from "./proxy-rules.ts";

describe("proxyDecision", () => {
  it("lets everything through where sign-in is off", () => {
    expect(
      proxyDecision({ pathname: "/", hasSession: false, signInOn: false }),
    ).toBe("pass");
  });

  it("lets a request with a session cookie through", () => {
    expect(
      proxyDecision({
        pathname: "/companies",
        hasSession: true,
        signInOn: true,
      }),
    ).toBe("pass");
  });

  it.each([
    "/sign-in",
    "/auth/google",
    "/auth/google/callback",
    "/api/schedule",
    "/api/queue",
  ])("keeps %s open without a session", (pathname) => {
    expect(proxyDecision({ pathname, hasSession: false, signInOn: true })).toBe(
      "pass",
    );
  });

  it.each(["/", "/companies", "/settings", "/sign-in-later", "/auth/googlex"])(
    "sends a page visitor without a session from %s to sign-in",
    (pathname) => {
      expect(
        proxyDecision({ pathname, hasSession: false, signInOn: true }),
      ).toBe("sign-in");
    },
  );

  it.each(["/api/check-status", "/api/companies-csv", "/api/queue/extra"])(
    "answers 401 to an API call to %s without a session",
    (pathname) => {
      expect(
        proxyDecision({ pathname, hasSession: false, signInOn: true }),
      ).toBe("unauthorized");
    },
  );
});
