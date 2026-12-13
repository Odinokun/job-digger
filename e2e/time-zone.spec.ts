import { expect, test } from "@playwright/test";
import { drizzle } from "drizzle-orm/node-postgres";

import { checkRuns } from "../src/server/db/schema.ts";
import { seedSystemUser } from "../src/server/db/system-user.ts";
import { resetDatabase } from "./database.ts";
import { e2eDatabaseUrl } from "./env.ts";

/**
 * Dates follow the browser's time zone, not the server's (task 7.18). Tokyo has
 * no daylight saving time and differs from both UTC (CI) and the author's zone,
 * so the expected text means the zone really came from the browser.
 */

test.use({ timezoneId: "Asia/Tokyo" });

test.beforeAll(async () => {
  await resetDatabase();

  const db = drizzle(e2eDatabaseUrl);

  try {
    const user = await seedSystemUser(db);

    await db.insert(checkRuns).values({
      userId: user.id,
      startedAt: new Date("2026-12-12T10:02:00Z"),
      finishedAt: new Date("2026-12-12T10:05:00Z"),
      summaryShownAt: new Date("2026-12-12T10:05:00Z"),
    });
  } finally {
    await db.$client.end();
  }
});

test("History shows the start time in the browser's time zone", async ({
  page,
  context,
}) => {
  await page.goto("/history");

  // 10:02 UTC is 19:02 in Tokyo.
  await expect(
    page.getByRole("table", { name: "Check history" }).getByRole("cell", {
      name: "Dec 12, 2026, 7:02 PM",
    }),
  ).toBeVisible();

  const cookies = await context.cookies();
  expect(cookies).toContainEqual(
    expect.objectContaining({ name: "time-zone", value: "Asia/Tokyo" }),
  );
});
