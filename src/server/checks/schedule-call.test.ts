import { describe, expect, it } from "vitest";

import { parseScheduleSecret } from "./schedule-call.ts";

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
