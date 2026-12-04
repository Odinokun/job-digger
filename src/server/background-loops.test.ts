import { describe, expect, it } from "vitest";

import { shouldRunBackgroundLoops } from "./background-loops.ts";

describe("shouldRunBackgroundLoops", () => {
  it("runs the loops locally, where VERCEL is not set", () => {
    expect(shouldRunBackgroundLoops({})).toBe(true);
  });

  it("runs the loops when VERCEL is empty", () => {
    expect(shouldRunBackgroundLoops({ VERCEL: "" })).toBe(true);
  });

  it("does not run the loops on Vercel", () => {
    expect(shouldRunBackgroundLoops({ VERCEL: "1" })).toBe(false);
  });
});
