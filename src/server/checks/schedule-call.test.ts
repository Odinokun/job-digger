import { describe, expect, it } from "vitest";

import { handleScheduleCall, parseScheduleSecret } from "./schedule-call.ts";

const secret = "a".repeat(32);

describe("parseScheduleSecret", () => {
  it("turns the route off when the secret is not set", () => {
    expect(parseScheduleSecret(undefined)).toBeNull();
    expect(parseScheduleSecret("")).toBeNull();
    expect(parseScheduleSecret("   ")).toBeNull();
  });

  it("returns the secret without surrounding spaces", () => {
    expect(parseScheduleSecret(` ${secret} `)).toBe(secret);
  });

  it("refuses a secret shorter than 32 characters", () => {
    expect(() => parseScheduleSecret("a".repeat(31))).toThrow(
      /SCHEDULE_SECRET/,
    );
  });
});

describe("handleScheduleCall", () => {
  function call(authorization?: string): Request {
    return new Request("https://example.test/api/schedule", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    });
  }

  function counter() {
    const state = { passes: 0 };
    return {
      state,
      runPass: async () => {
        state.passes += 1;
      },
    };
  }

  it("answers 404 when the route is off", async () => {
    const { state, runPass } = counter();

    const response = await handleScheduleCall(call(`Bearer ${secret}`), {
      rawSecret: undefined,
      runPass,
    });

    expect(response.status).toBe(404);
    expect(state.passes).toBe(0);
  });

  it("answers 401 without the secret or with a wrong one", async () => {
    const { state, runPass } = counter();

    for (const authorization of [
      undefined,
      secret,
      `Bearer ${"b".repeat(32)}`,
      `Bearer ${secret}x`,
      `Basic ${secret}`,
    ]) {
      const response = await handleScheduleCall(call(authorization), {
        rawSecret: secret,
        runPass,
      });
      expect(response.status, String(authorization)).toBe(401);
    }

    expect(state.passes).toBe(0);
  });

  it("runs one schedule pass with the right secret", async () => {
    const { state, runPass } = counter();

    const response = await handleScheduleCall(call(`Bearer ${secret}`), {
      rawSecret: secret,
      runPass,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(state.passes).toBe(1);
  });
});
