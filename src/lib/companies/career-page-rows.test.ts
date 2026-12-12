import { describe, expect, it } from "vitest";

import {
  listsAddress,
  repeatedRows,
  splitPastedAddresses,
} from "./career-page-rows";

describe("splitPastedAddresses", () => {
  it("splits a pasted column of addresses into one per row", () => {
    expect(
      splitPastedAddresses(
        "jobs.lever.co/acme\r\n\n  https://job-boards.greenhouse.io/acme \n",
      ),
    ).toEqual(["jobs.lever.co/acme", "https://job-boards.greenhouse.io/acme"]);
  });

  it("splits addresses separated by spaces or tabs", () => {
    expect(
      splitPastedAddresses("a.example/jobs\tb.example/jobs c.example"),
    ).toEqual(["a.example/jobs", "b.example/jobs", "c.example"]);
  });

  it("keeps one address as one", () => {
    expect(splitPastedAddresses(" jobs.lever.co/acme ")).toEqual([
      "jobs.lever.co/acme",
    ]);
  });
});

describe("listsAddress", () => {
  it("finds the address among the rows however it is written", () => {
    expect(
      listsAddress(
        ["", "https://www.jobs.lever.co/acme/"],
        "jobs.lever.co/acme",
      ),
    ).toBe(true);
    expect(listsAddress(["jobs.lever.co/acme"], "jobs.lever.co/other")).toBe(
      false,
    );
    expect(listsAddress([""], "")).toBe(false);
  });
});

describe("repeatedRows", () => {
  it("marks a row that repeats an earlier one, however it is written", () => {
    expect(
      repeatedRows([
        "jobs.lever.co/acme",
        "",
        "https://www.jobs.lever.co/acme/",
        "jobs.ashbyhq.com/acme",
        "jobs.lever.co/acme",
      ]),
    ).toEqual(new Set([2, 4]));
  });

  it("does not count blank rows or unusable addresses as repeats", () => {
    expect(repeatedRows(["", "  ", "ftp://x", "ftp://x"])).toEqual(new Set());
  });

  it("tells filters of one page apart by their query", () => {
    expect(
      repeatedRows([
        "mozilla.org/careers/listings/?location=Canada",
        "mozilla.org/careers/listings/?location=US",
      ]),
    ).toEqual(new Set());
  });
});
