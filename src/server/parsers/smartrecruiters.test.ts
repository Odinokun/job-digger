import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  parseSmartRecruitersPostings,
  smartRecruitersCompany,
} from "./smartrecruiters.ts";

/**
 * A real Posting API answer, five Playtech postings (src/server/http/testing).
 * The `creator` fields (recruiter names) were taken out before saving.
 */
const playtech: unknown = JSON.parse(
  readFileSync(
    new URL(
      "../http/testing/responses/api.smartrecruiters.com/v1/companies/Playtech/postings",
      import.meta.url,
    ),
    "utf8",
  ),
);

describe("smartRecruitersCompany", () => {
  it("reads the company from the careers page and from a job of it", () => {
    expect(
      smartRecruitersCompany("https://careers.smartrecruiters.com/Playtech"),
    ).toBe("Playtech");
    expect(
      smartRecruitersCompany("https://jobs.smartrecruiters.com/Playtech/"),
    ).toBe("Playtech");
    expect(
      smartRecruitersCompany(
        "https://jobs.smartrecruiters.com/Playtech/744000158486380-game-artist-animator",
      ),
    ).toBe("Playtech");
  });

  it("is null where the address names no company", () => {
    expect(
      smartRecruitersCompany("https://jobs.smartrecruiters.com/"),
    ).toBeNull();
    expect(
      smartRecruitersCompany("https://www.smartrecruiters.com/Playtech"),
    ).toBeNull();
    expect(smartRecruitersCompany("https://playtech.com/jobs")).toBeNull();
    expect(smartRecruitersCompany("not an address")).toBeNull();
  });
});

describe("parseSmartRecruitersPostings", () => {
  it("reads every posting of a real answer", () => {
    const result = parseSmartRecruitersPostings(playtech);

    expect(result.ok && result.vacancies).toHaveLength(5);
    expect(result.ok && result.vacancies[0]).toEqual({
      externalId: "744000166709550",
      title: "QA Engineer",
      url: "https://jobs.smartrecruiters.com/Playtech/744000166709550",
      // "Tallinn, , Estonia": the empty region is dropped.
      location: "Tallinn, Estonia",
    });
  });

  it("notes a remote posting and trims the title", () => {
    const result = parseSmartRecruitersPostings(playtech);

    expect(result.ok && result.vacancies[1].location).toBe(
      "Kyiv, Ukraine, remote",
    );
    expect(result.ok && result.vacancies[2].title).toBe(
      "Finance Applications Specialist",
    );
  });

  it("drops a city repeated as the region", () => {
    const result = parseSmartRecruitersPostings({
      content: [
        {
          id: "1",
          name: "Developer",
          company: { identifier: "Acme" },
          location: { fullLocation: "Kyiv, Kyiv, Ukraine", remote: false },
        },
      ],
    });

    expect(result.ok && result.vacancies[0].location).toBe("Kyiv, Ukraine");
  });

  it("leaves the location empty when there is none", () => {
    const result = parseSmartRecruitersPostings({
      content: [
        { id: "1", name: "Developer", company: { identifier: "Acme" } },
      ],
    });

    expect(result.ok && result.vacancies[0].location).toBeNull();
  });

  it("refuses an answer that is not a list of postings", () => {
    expect(parseSmartRecruitersPostings({ jobs: [] }).ok).toBe(false);
    expect(parseSmartRecruitersPostings(null).ok).toBe(false);
  });

  it("skips a posting with an empty title and counts it", () => {
    const result = parseSmartRecruitersPostings({
      content: [
        { id: "1", name: " ", company: { identifier: "Acme" } },
        { id: "2", name: "Developer", company: { identifier: "Acme" } },
      ],
    });

    expect(result.ok && result.vacancies).toHaveLength(1);
    expect(result.ok && result.skipped).toBe(1);
  });

  it("refuses the whole answer when one posting has a broken structure", () => {
    const result = parseSmartRecruitersPostings({
      content: [
        { id: "1", name: "Developer", company: { identifier: "Acme" } },
        { id: 2, name: "Tester" },
      ],
    });

    expect(result.ok).toBe(false);
  });
});
