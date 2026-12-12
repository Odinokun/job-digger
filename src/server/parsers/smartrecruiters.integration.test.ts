import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createHttpClient } from "../http/client.ts";
import type { HostLimiter } from "../http/host-limiter.ts";
import { startFakeWeb, type FakeWeb } from "../http/testing/fake-web.ts";
import { readSmartRecruiters } from "./smartrecruiters.ts";

/** The request schedule is not tested here - it has its own tests. */
const noLimits: HostLimiter = { run: (_host, task) => task() };

/** The fake web server with real saved responses. */
let fakeWeb: FakeWeb;

beforeAll(async () => {
  fakeWeb = await startFakeWeb({
    root: fileURLToPath(new URL("../http/testing/responses", import.meta.url)),
    port: 0,
  });
});

afterAll(async () => {
  await fakeWeb.close();
});

/** A client that goes to the given server instead of real sites. */
function clientFor(origin: string) {
  return createHttpClient({
    fakeOrigin: origin,
    limiter: noLimits,
    sleep: async () => {},
    timeoutMs: 100,
  });
}

/** A separate server with one response - for cases the saved ones do not have. */
async function withServer(
  respond: (response: ServerResponse) => void,
  run: (origin: string) => Promise<void>,
) {
  const server: Server = createServer((_request, response) =>
    respond(response),
  );
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));

  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}

describe("readSmartRecruiters", () => {
  it("reads the postings of a real company", async () => {
    const result = await readSmartRecruiters(
      "https://careers.smartrecruiters.com/Playtech",
      clientFor(fakeWeb.origin),
    );

    // The saved answer holds five of Playtech's 95 postings, a page shorter
    // than the page size: the list ends there.
    expect(result).toMatchObject({ ok: true, skipped: 0 });
    expect(result.ok && result.vacancies).toHaveLength(5);
    expect(result.ok && result.truncated).toBeFalsy();
  });

  it("reads further pages and stops at the limit", async () => {
    // The fake server ignores `offset`, so every page is the same five
    // postings; with a page size of five each page looks full.
    const result = await readSmartRecruiters(
      "https://careers.smartrecruiters.com/Playtech",
      clientFor(fakeWeb.origin),
      { pageSize: 5, maxPages: 2 },
    );

    expect(result.ok && result.vacancies).toHaveLength(10);
    expect(result.ok && result.truncated).toBe(true);
  });

  it("stops when the total is read, without asking for an empty page", async () => {
    let requests = 0;

    await withServer(
      (response) => {
        requests += 1;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            offset: 0,
            limit: 1,
            totalFound: 1,
            content: [
              { id: "1", name: "Developer", company: { identifier: "Acme" } },
            ],
          }),
        );
      },
      async (origin) => {
        const result = await readSmartRecruiters(
          "https://careers.smartrecruiters.com/Acme",
          clientFor(origin),
          { pageSize: 1, maxPages: 5 },
        );

        expect(result.ok && result.vacancies).toHaveLength(1);
        expect(result.ok && result.truncated).toBeFalsy();
      },
    );

    expect(requests).toBe(1);
  });

  it("reads an unknown company as an empty list", async () => {
    // The API answers 200 with nothing for any name, so an unknown company
    // cannot be told from one without vacancies (checked 12.12.2026).
    await withServer(
      (response) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({ offset: 0, limit: 100, totalFound: 0, content: [] }),
        );
      },
      async (origin) => {
        const result = await readSmartRecruiters(
          "https://careers.smartrecruiters.com/no-such-company",
          clientFor(origin),
        );

        expect(result).toEqual({ ok: true, vacancies: [], skipped: 0 });
      },
    );
  });

  it("does not request anything for an address that is not a career page", async () => {
    const result = await readSmartRecruiters(
      "https://www.smartrecruiters.com/Playtech",
      // Nobody listens on port 1: if a request went out, it would be fetch-failed.
      clientFor("http://127.0.0.1:1"),
    );

    expect(result).toEqual({ ok: false, error: { reason: "unreadable" } });
  });
});
