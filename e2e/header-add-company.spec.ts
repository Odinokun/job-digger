import { expect, test, type Locator, type Page } from "@playwright/test";

import { resetDatabase } from "./database.ts";
import { companyCard } from "./locators.ts";

/**
 * Add company in the header (task header-add-company): the modal opens from any
 * page, Save stays on it, and an open Companies list shows the company at once.
 *
 * The boards are on the fake web server (src/server/http/testing/README.md).
 */

test.beforeEach(resetDatabase);

function headerButton(page: Page): Locator {
  return page.getByRole("banner").getByRole("button", { name: "Add company" });
}

async function addLeverDemo(page: Page): Promise<void> {
  await headerButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Add company" });
  await dialog.getByLabel("Company website").fill("jobs.lever.co/leverdemo");
  await dialog.getByLabel("Company website").blur();
  await dialog.getByLabel("Company name").fill("Lever Demo");
  await dialog.getByLabel("Company website").fill("lever-demo.example");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

test("from Jobs: stays on the page and runs the first check", async ({
  page,
}) => {
  await page.goto("/");
  await addLeverDemo(page);

  await expect(page).toHaveURL(/\/$/);
  await expect(
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Jobs/ }),
  ).toHaveText("Jobs 10", { timeout: 15_000 });
});

test("from Companies: the card appears before the first check ends, then shows its result", async ({
  page,
}) => {
  await page.goto("/companies");

  // The second POST is the first check: it waits until the card has been seen.
  let posts = 0;
  let releaseCheck = () => {};
  const held = new Promise<void>((resolve) => (releaseCheck = resolve));
  await page.route("**/companies", async (route) => {
    if (route.request().method() === "POST" && ++posts === 2) await held;
    await route.continue();
  });

  await addLeverDemo(page);
  const card = companyCard(page, "Lever Demo");
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("Last checked: now");

  releaseCheck();
  await expect(card).toContainText("Last checked: now", { timeout: 15_000 });
});

for (const width of [390, 768, 1280]) {
  test(`the buttons keep to the right edge at ${width} px during a general check`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    // The state of a running check, without racing the fake server's instant answers.
    await page.route("**/api/check-status", (route) =>
      route.fulfill({
        json: {
          run: {
            total: 300,
            checked: 120,
            failed: 0,
            newVacancies: 0,
            removedVacancies: 0,
          },
          summary: null,
          unread: 0,
          findingNewPages: false,
        },
      }),
    );
    await page.goto("/companies");

    // In the header from lg, after the page title below it.
    const banner = page.getByRole("banner");
    const place = width < 1024 ? page.getByRole("main") : banner;
    await expect(place.getByText("Checking 120/300")).toBeVisible();

    const last =
      width < 768
        ? banner.getByRole("button", { name: "Menu" })
        : headerButton(page);
    const box = await last.boundingBox();
    const main = await page
      .getByRole("navigation", { name: "Company lists" })
      .boundingBox();
    if (!box || !main) throw new Error("the header or the list is not visible");
    expect(
      Math.abs(box.x + box.width - (main.x + main.width)),
    ).toBeLessThanOrEqual(1);
  });
}
