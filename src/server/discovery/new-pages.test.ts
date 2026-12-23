import { describe, expect, it } from "vitest";

import type { Finding } from "./discover.ts";
import { decideNewPages } from "./new-pages.ts";

const SITE_BOARD: Finding = {
  url: "https://jobs.lever.co/acme",
  platform: "lever",
  via: "site",
  trial: { kind: "read", vacancies: 3, more: false },
  ownership: null,
};

const OWN_PAGE: Finding = {
  url: "https://acme.example/careers",
  platform: "unsupported",
  via: "site",
  trial: { kind: "unsupported" },
  ownership: null,
};

const KNOWN_ATS_PAGE: Finding = {
  ...OWN_PAGE,
  url: "https://acme.teamtailor.com/jobs/56-product-manager",
};

const NAME_BOARD: Finding = {
  url: "https://jobs.ashbyhq.com/acme",
  platform: "ashby",
  via: "name",
  trial: { kind: "read", vacancies: 2, more: false },
  ownership: { kind: "unknown" },
};

const SILENT_BOARD: Finding = {
  ...SITE_BOARD,
  url: "https://job-boards.greenhouse.io/acme",
  platform: "greenhouse",
  trial: { kind: "failed" },
};

const none = new Set<string>();
const base = { siteFailed: false, taken: none, owned: none };

describe("decideNewPages", () => {
  it("adds a reliable readable finding and leaves the status alone", () => {
    expect(
      decideNewPages({
        findings: [SITE_BOARD],
        siteFailed: false,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [SITE_BOARD.url], status: null });
  });

  it("adds a board found by name once it links to the company site", () => {
    const confirmed: Finding = {
      ...NAME_BOARD,
      ownership: { kind: "confirmed" },
    };

    expect(
      decideNewPages({
        findings: [confirmed],
        siteFailed: false,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [confirmed.url], status: null });
  });

  it("leaves out an own page next to a readable board", () => {
    expect(
      decideNewPages({
        findings: [SITE_BOARD, OWN_PAGE],
        siteFailed: false,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [SITE_BOARD.url], status: null });
  });

  it("does not add a board found by name alone but says there may be a page", () => {
    expect(
      decideNewPages({
        findings: [NAME_BOARD],
        siteFailed: false,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [], status: "possible_page" });
  });

  it("calls the company unsupported for an own page but does not add it", () => {
    // An unread page puts the company into Needs attention, and a page the user
    // has deleted would come back with every search.
    expect(
      decideNewPages({
        findings: [OWN_PAGE],
        siteFailed: false,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [], status: "unsupported" });
  });

  it("adds a page on a known ATS without a parser", () => {
    // It shows which parser is missing (task 5.15).
    expect(
      decideNewPages({
        findings: [KNOWN_ATS_PAGE],
        siteFailed: false,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [KNOWN_ATS_PAGE.url], status: "unsupported" });
  });

  it("calls a check failed when a board did not answer", () => {
    expect(
      decideNewPages({
        findings: [SILENT_BOARD, OWN_PAGE],
        siteFailed: false,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [], status: "check_failed" });
  });

  it("calls a check failed when the company site did not answer", () => {
    expect(
      decideNewPages({
        findings: [],
        siteFailed: true,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [], status: "check_failed" });
  });

  it("says not found when there is nothing", () => {
    expect(
      decideNewPages({
        findings: [],
        siteFailed: false,
        taken: none,
        owned: none,
      }),
    ).toEqual({ add: [], status: "not_found" });
  });

  it("never takes a page another company already tracks", () => {
    // Save would refuse it with `source-taken` anyway (task 5.08).
    expect(
      decideNewPages({
        findings: [SITE_BOARD, NAME_BOARD],
        siteFailed: false,
        taken: new Set([SITE_BOARD.url, NAME_BOARD.url]),
        owned: none,
      }),
    ).toEqual({ add: [], status: "not_found" });
  });

  it("counts a page the company already has without adding it again", () => {
    expect(
      decideNewPages({
        ...base,
        findings: [OWN_PAGE],
        owned: new Set([OWN_PAGE.url]),
      }),
    ).toEqual({ add: [], status: "unsupported" });
  });
});
