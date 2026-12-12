import { expect, test } from "@playwright/test";

import { resetDatabase } from "./database.ts";

/**
 * The "Back to top" arrow (task back-to-top-button). A low window makes Settings
 * longer than two window heights, so the scenario needs no data.
 */

test.beforeAll(resetDatabase);

test("the arrow appears after a window of scrolling and brings the page back to the top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 300 });
  await page.goto("/settings");
  const arrow = page.getByRole("button", { name: "Back to top" });

  await expect(arrow).toHaveCount(0);

  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await expect(arrow).toBeVisible();

  await arrow.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(arrow).toHaveCount(0);
  await expect(page.getByRole("main")).toBeFocused();
});
