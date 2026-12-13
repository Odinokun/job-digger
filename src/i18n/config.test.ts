import { describe, expect, it } from "vitest";

import { parseTimeZone } from "./config";

describe("parseTimeZone (task 7.18)", () => {
  it("takes a time zone name the runtime knows", () => {
    expect(parseTimeZone("Europe/Kyiv")).toBe("Europe/Kyiv");
    expect(parseTimeZone("America/Argentina/Buenos_Aires")).toBe(
      "America/Argentina/Buenos_Aires",
    );
    expect(parseTimeZone("UTC")).toBe("UTC");
  });

  it("ignores a missing cookie", () => {
    expect(parseTimeZone(undefined)).toBeUndefined();
    expect(parseTimeZone("")).toBeUndefined();
  });

  it("ignores a value the runtime cannot format with", () => {
    expect(parseTimeZone("Mars/Olympus_Mons")).toBeUndefined();
    expect(parseTimeZone("<script>")).toBeUndefined();
  });

  it("ignores an overlong value without asking the runtime", () => {
    expect(parseTimeZone(`Europe/${"x".repeat(100)}`)).toBeUndefined();
  });

  it("ignores anything that is not a string", () => {
    expect(parseTimeZone(3)).toBeUndefined();
    expect(parseTimeZone(null)).toBeUndefined();
  });
});
