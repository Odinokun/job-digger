import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createHttpClient, MAX_BYTES } from "../http/client.ts";
import type { HostLimiter } from "../http/host-limiter.ts";
import { startFakeWeb, type FakeWeb } from "../http/testing/fake-web.ts";
import { readAshby } from "./ashby.ts";

/** The request schedule is not tested here - it has its own tests. */
const noLimits: HostLimiter = { run: (_host, task) => task() };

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

/** A client with the default shared size limit - as in the app. */
function clientFor(origin: string) {
  return createHttpClient({
    fakeOrigin: origin,
    limiter: noLimits,
    sleep: async () => {},
    timeoutMs: 5000,
  });
}

/** `host` is the site the request was for: `api.ashbyhq.com` or `jobs.ashbyhq.com`. */
async function withServer(
  respond: (response: ServerResponse, host: string) => void,
  run: (origin: string) => Promise<void>,
) {
  const server: Server = createServer((request, response) =>
    respond(response, request.url?.split("/")[1] ?? ""),
  );
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));

  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}

describe("readAshby", () => {
  it("reads the vacancies of a real board", async () => {
    const result = await readAshby(
      "https://jobs.ashbyhq.com/linear",
      clientFor(fakeWeb.origin),
    );

    expect(result.ok && result.vacancies).toHaveLength(33);
  });

  it("reads the board page when the API does not know the board", async () => {
    // As in reality: the API answers 404 for SKELAR, its page is live (22.12.2026).
    const result = await readAshby(
      "https://jobs.ashbyhq.com/SKELAR",
      clientFor(fakeWeb.origin),
    );

    expect(result.ok && result.vacancies).toHaveLength(98);
  });

  it("does not hide an API failure other than 404 behind the page", async () => {
    const page = `<script>\nwindow.__appData = {"jobBoard":{"jobPostings":[]}};\n</script>`;

    await withServer(
      (response, host) => {
        response.writeHead(host === "api.ashbyhq.com" ? 403 : 200);
        response.end(page);
      },
      async (origin) => {
        const result = await readAshby(
          "https://jobs.ashbyhq.com/acme",
          clientFor(origin),
        );

        expect(result).toEqual({
          ok: false,
          error: { reason: "bad-status", status: 403 },
        });
      },
    );
  });

  it("reports the page's own failure after a 404 from the API", async () => {
    await withServer(
      (response, host) => {
        response.writeHead(host === "api.ashbyhq.com" ? 404 : 403);
        response.end();
      },
      async (origin) => {
        const result = await readAshby(
          "https://jobs.ashbyhq.com/acme",
          clientFor(origin),
        );

        expect(result).toEqual({
          ok: false,
          error: { reason: "bad-status", status: 403 },
        });
      },
    );
  });

  it("reports a board that does not exist", async () => {
    // For an unknown board both the real API and the page answer 404 (checked
    // 22.12.2026), and so does the fake web server without a response.
    const result = await readAshby(
      "https://jobs.ashbyhq.com/no-such-board",
      clientFor(fakeWeb.origin),
    );

    expect(result).toEqual({ ok: false, error: { reason: "not-found" } });
  });

  it("does not request anything for an address that is not an Ashby board", async () => {
    const result = await readAshby(
      "https://bosch.com/careers",
      // Nobody listens on port 1: if a request went out, it would be fetch-failed.
      clientFor("http://127.0.0.1:1"),
    );

    expect(result).toEqual({ ok: false, error: { reason: "unreadable" } });
  });

  it("reads a board larger than the usual response limit", async () => {
    // Ashby returns all vacancies with descriptions in one request: the OpenAI
    // board is 14 MB against the usual 5 MB limit. So the parser asks for more for its API.
    const description = "x".repeat(64 * 1024);
    const count = Math.ceil((MAX_BYTES * 1.5) / description.length);
    const board = {
      apiVersion: "1",
      jobs: Array.from({ length: count }, (_, i) => ({
        id: `job-${i}`,
        title: `Job ${i}`,
        jobUrl: `https://jobs.ashbyhq.com/acme/job-${i}`,
        location: "Remote",
        isListed: true,
        descriptionPlain: description,
      })),
    };

    await withServer(
      (response) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify(board));
      },
      async (origin) => {
        const result = await readAshby(
          "https://jobs.ashbyhq.com/acme",
          clientFor(origin),
        );

        expect(result.ok && result.vacancies).toHaveLength(count);
      },
    );
  });

  it("reports an answer that is not JSON", async () => {
    await withServer(
      (response) => {
        response.writeHead(200);
        response.end("<html>maintenance</html>");
      },
      async (origin) => {
        const result = await readAshby(
          "https://jobs.ashbyhq.com/acme",
          clientFor(origin),
        );

        expect(result).toEqual({ ok: false, error: { reason: "unreadable" } });
      },
    );
  });
});
