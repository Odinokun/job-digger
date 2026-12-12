import { describe, expect, it } from "vitest";

import { failureReasonKey } from "./failed-sources";

describe("failureReasonKey", () => {
  it("names the text of each reason, shared by the drawer and the card", () => {
    expect(failureReasonKey("not-found")).toBe("notFound");
    expect(failureReasonKey("unreadable")).toBe("unreadable");
    expect(failureReasonKey("bad-status")).toBe("badStatus");
    expect(failureReasonKey("fetch-failed")).toBe("fetchFailed");
    expect(failureReasonKey("stalled")).toBe("stalled");
    expect(failureReasonKey("abandoned")).toBe("abandoned");
    expect(failureReasonKey("crashed")).toBe("crashed");
  });
});
