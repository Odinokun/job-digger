import { describe, expect, it } from "vitest";

import {
  canAddFinding,
  isReliableFinding,
  joinsListByItself,
  type ListedFinding,
} from "./findings";

function finding(
  via: ListedFinding["via"],
  ownership: ListedFinding["ownership"],
  change: Partial<ListedFinding> = {},
): ListedFinding {
  return {
    via,
    ownership,
    trial: { kind: "read" },
    trackedIn: null,
    ...change,
  };
}

describe("isReliableFinding", () => {
  it("relies on what the company site links to", () => {
    expect(isReliableFinding(finding("site", null))).toBe(true);
  });

  it("relies on a board found by name only when it links to the company site", () => {
    // The author's decision of 19.11.2026 (tasks/5.05-page-ownership-check.md).
    expect(isReliableFinding(finding("name", { kind: "confirmed" }))).toBe(
      true,
    );
    expect(isReliableFinding(finding("name", { kind: "unknown" }))).toBe(false);
    expect(isReliableFinding(finding("name", { kind: "other" }))).toBe(false);
  });
});

describe("canAddFinding", () => {
  it("adds a page that was read and nobody tracks", () => {
    expect(canAddFinding(finding("name", { kind: "unknown" }))).toBe(true);
  });

  it("never adds a page it could not read or another company tracks", () => {
    expect(
      canAddFinding(finding("site", null, { trial: { kind: "failed" } })),
    ).toBe(false);
    expect(
      canAddFinding(finding("site", null, { trial: { kind: "unsupported" } })),
    ).toBe(false);
    expect(
      canAddFinding(finding("site", null, { trackedIn: { name: "Acme" } })),
    ).toBe(false);
  });
});

describe("joinsListByItself", () => {
  it("puts a reliable page that can be added straight into the list", () => {
    expect(joinsListByItself(finding("site", null))).toBe(true);
    expect(joinsListByItself(finding("name", { kind: "confirmed" }))).toBe(
      true,
    );
  });

  it("leaves a doubtful page for the user to add", () => {
    expect(joinsListByItself(finding("name", { kind: "unknown" }))).toBe(false);
    expect(
      joinsListByItself(finding("site", null, { trial: { kind: "failed" } })),
    ).toBe(false);
  });
});
