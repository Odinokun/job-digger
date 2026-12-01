import { expect, test } from "@playwright/test";

import { resetDatabase } from "./database.ts";

/**
 * The page must not move between screens (task layout-shift). Playwright hides
 * scrollbars in headless mode, and the shift came from exactly the scrollbar, so here
 * they are visible. The window is low: Settings scrolls in it, an empty Jobs does not.
 */
test.use({
  viewport: { width: 1280, height: 480 },
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
});

test.beforeAll(resetDatabase);

test("content keeps its place whether the page scrolls or not", async ({
  page,
}) => {
  const scrolls = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollHeight >
        document.documentElement.clientHeight,
    );
  const left = (name: string) =>
    page
      .getByRole("heading", { level: 1, name })
      .evaluate((heading) => heading.getBoundingClientRect().left);

  await page.goto("/");
  await expect(page.getByRole("main")).toBeVisible();
  await expect.poll(scrolls).toBe(false);
  const shortPage = await left("Jobs");

  await page.goto("/settings");
  await expect.poll(scrolls).toBe(true);
  expect(await left("Settings")).toBe(shortPage);
});

test("Settings shows its own placeholder while it loads", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  // The page itself is held back; prefetches, which bring the placeholder, go through.
  await page.route(/\/settings\?.*_rsc/, async (route) => {
    if (route.request().headers()["next-router-prefetch"] === undefined) {
      await held;
    }
    await route.continue();
  });

  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("banner")
    .getByRole("link", { name: "Settings" })
    .click();

  const placeholder = page.locator('[aria-busy="true"]');
  await expect(placeholder.getByRole("heading", { level: 1 })).toHaveText(
    "Settings",
  );

  release();
  await expect(placeholder).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Appearance" })).toBeVisible();
});
