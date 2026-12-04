import { afterEach, describe, expect, it, vi } from "vitest";

import type { DrainResult } from "./drain.ts";
import { handleQueueCall, kickQueue } from "./queue-call.ts";

const secret = "a".repeat(32);
const origin = "https://jobs.example.test";

afterEach(() => {
  vi.restoreAllMocks();
});

function call(authorization?: string): Request {
  return new Request(`${origin}/api/queue`, {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });
}

/** Collects the work `after()` would run once the response is sent. */
function deferred() {
  const work: (() => Promise<void>)[] = [];
  return {
    defer: (task: () => Promise<void>) => {
      work.push(task);
    },
    runAll: async () => {
      for (const task of work) await task();
    },
    work,
  };
}

describe("handleQueueCall", () => {
  function setup({
    rawSecret = secret,
    loopsRunning = false,
    result = "done" as DrainResult,
  } = {}) {
    const later = deferred();
    const kicked: string[] = [];
    const drain = vi.fn(async () => result);
    const options = {
      rawSecret,
      loopsRunning,
      defer: later.defer,
      drain,
      kick: async (to: string) => {
        kicked.push(to);
      },
    };
    return { later, kicked, drain, options };
  }

  it("is off while the local background loop runs the queue", async () => {
    const { later, options } = setup({ loopsRunning: true });

    const response = await handleQueueCall(call(`Bearer ${secret}`), options);

    expect(response.status).toBe(404);
    expect(later.work).toHaveLength(0);
  });

  it("is off without the secret and refuses a wrong one", async () => {
    const off = setup({ rawSecret: "" });
    expect(
      (await handleQueueCall(call(`Bearer ${secret}`), off.options)).status,
    ).toBe(404);

    const wrong = setup();
    expect(
      (await handleQueueCall(call(`Bearer ${"b".repeat(32)}`), wrong.options))
        .status,
    ).toBe(401);
    expect(wrong.later.work).toHaveLength(0);
  });

  it("answers at once and drains the queue after the response", async () => {
    const { later, drain, kicked, options } = setup();

    const response = await handleQueueCall(call(`Bearer ${secret}`), options);

    expect(response.status).toBe(202);
    expect(drain).not.toHaveBeenCalled();

    await later.runAll();
    expect(drain).toHaveBeenCalledOnce();
    expect(kicked).toEqual([]);
  });

  it("starts the next handler on its own origin when tasks are left", async () => {
    const { later, kicked, options } = setup({ result: "more" });

    await handleQueueCall(call(`Bearer ${secret}`), options);
    await later.runAll();

    expect(kicked).toEqual([origin]);
  });

  it("logs a failed drain instead of throwing it after the response", async () => {
    const { later, options } = setup();
    options.drain.mockRejectedValue(new Error("database is down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await handleQueueCall(call(`Bearer ${secret}`), options);
    await later.runAll();

    expect(log).toHaveBeenCalled();
  });
});

describe("kickQueue", () => {
  it("calls the queue route with the secret", async () => {
    const fetchQueue = vi.fn<
      (url: string, init: RequestInit) => Promise<Response>
    >(async () => new Response(null, { status: 202 }));

    await kickQueue({ origin, rawSecret: secret, fetch: fetchQueue });

    expect(fetchQueue).toHaveBeenCalledOnce();
    const [url, init] = fetchQueue.mock.calls[0];
    expect(url).toBe(`${origin}/api/queue`);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("authorization")).toBe(
      `Bearer ${secret}`,
    );
  });

  it("does nothing while the secret is not set", async () => {
    const fetchQueue = vi.fn();

    await kickQueue({ origin, rawSecret: undefined, fetch: fetchQueue });

    expect(fetchQueue).not.toHaveBeenCalled();
  });

  it("logs a refused or failed call instead of throwing it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await kickQueue({
      origin,
      rawSecret: secret,
      fetch: async () => new Response(null, { status: 500 }),
    });
    await kickQueue({
      origin,
      rawSecret: secret,
      fetch: async () => {
        throw new Error("network");
      },
    });

    expect(log).toHaveBeenCalledTimes(2);
  });
});
