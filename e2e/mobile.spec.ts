import { expect, test, type Page } from "@playwright/test";

import { localeCookieName, locales } from "../src/i18n/config.ts";
import { resetDatabase } from "./database.ts";
import { companyCard } from "./locators.ts";

/**
 * Phone (UI audit, A1): no page is wider than the screen, and the menu hides behind a
 * burger. Before, at 390 px, the header menu and a card with a long address stretched
 * the page to 413-484 px, and it scrolled sideways.
 *
 * A long address with filters, like real sources have (mozilla.org, Sigma): it has
 * to be cut with "…" inside the card rather than pull the card past the edge.
 */

test.use({ viewport: { width: 390, height: 844 } });
// Before each test, not once: two of them add the same company.
test.beforeEach(resetDatabase);

const LONG_CAREER_PAGE =
  "acme.example/careers/listings/?direction=engineering&location=north-america%2Ceurope&seniority=senior%2Clead&workplace=remote";

/** Adds a company with a board of 26 vacancies and waits for its first check. */
async function addDiscord(page: Page) {
  await page.goto("/companies");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const addDialog = page.getByRole("dialog", { name: "Add company" });
  await addDialog
    .getByLabel("Company website")
    .fill("job-boards.greenhouse.io/discord");
  await addDialog.getByLabel("Company website").blur();
  await addDialog.getByLabel("Company website").fill("discord.com");
  await addDialog.getByRole("button", { name: "Save" }).click();
  await expect(addDialog).toBeHidden();

  // The card starts the first check right after Save, so the page stays open until it
  // ends: leaving now could drop the request before it is sent. The header menu is
  // hidden behind the burger here, so the end is read from the card.
  await expect(
    companyCard(page, "Discord").getByText(/Last checked/),
  ).toBeVisible({ timeout: 15_000 });
}

/**
 * Runs the check in every language, because Ukrainian texts are longer, at 390 px and
 * at 320 px, the narrowest screen a page has to fit (WCAG 1.4.10 Reflow).
 */
async function onEveryPhone(page: Page, check: () => Promise<void>) {
  const url = page.url();

  for (const locale of locales) {
    await page
      .context()
      .addCookies([{ name: localeCookieName, value: locale, url }]);

    for (const width of [390, 320]) {
      await test.step(`${locale}, ${width} px`, async () => {
        await page.setViewportSize({ width, height: 844 });
        await check();
      });
    }
  }
}

async function expectNoSideScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test("no page scrolls sideways on a phone, and the menu opens from the burger", async ({
  page,
}) => {
  await page.goto("/companies");

  // A company with a long career page nothing can read: it lives on Not tracked and
  // shows the address on the card.
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const addDialog = page.getByRole("dialog", { name: "Add company" });
  await addDialog.getByLabel("Company website").fill("acme.example");
  await addDialog.getByLabel("Company name").fill("Acme");
  await addDialog
    .getByRole("textbox", { name: "Address" })
    .fill(LONG_CAREER_PAGE);
  await addDialog.getByRole("button", { name: "Save" }).click();
  await expect(addDialog).toBeHidden();

  // The header menu is not visible on a phone - only the burger; navigating closes the panel.
  await expect(
    page.getByRole("navigation", { name: "Main" }).first(),
  ).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await menu.getByRole("link", { name: "History" }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(menu).toBeHidden();

  await onEveryPhone(page, async () => {
    await page.goto("/companies?tab=not-tracked");
    await expect(companyCard(page, "Acme")).toBeVisible();
    await expectNoSideScroll(page);

    for (const path of ["/", "/companies", "/history", "/settings"]) {
      await page.goto(path);
      await expectNoSideScroll(page);
    }
  });
});

// Task drawer-close-tooltip: the cross had no tooltip, and with no label of its own it
// was "Close" in Ukrainian too, the default of HeroUI.
test("the cross of the menu has a tooltip in the language of the app", async ({
  page,
}) => {
  await page.goto("/");

  for (const [locale, menuName, closeName] of [
    ["en", "Menu", "Close"],
    ["uk", "Меню", "Закрити"],
  ]) {
    await test.step(locale, async () => {
      await page
        .context()
        .addCookies([
          { name: localeCookieName, value: locale, url: page.url() },
        ]);
      await page.reload();
      await page.getByRole("button", { name: menuName }).click();

      const menu = page.getByRole("dialog", { name: menuName });
      await menu.getByRole("button", { name: closeName }).hover();
      const tooltip = page.getByRole("tooltip");
      await expect(tooltip).toHaveText(closeName);
      // One line is 32 px high, two are 48: this close to the edge of the window the
      // last letter of the Ukrainian word went to a line of its own.
      expect((await tooltip.boundingBox())?.height).toBeLessThan(40);
    });
  }
});

// Task vacancy-row-mobile: the date and the actions used to sit next to a short title
// and drop under a long one, pressed to the left - in a different place on every row.
// Then they went under the title, and the buttons still moved with its line count.
// Now the company over the date, with the actions beside them, is above the title:
// Mark as read is at the same height from the top of every row and at the right
// edge, so after a row leaves Unread the next one's button is right under the finger.
test("on a phone Mark as read is at the same spot of every vacancy row", async ({
  page,
}) => {
  await addDiscord(page);

  await page.goto("/");
  const markAll = page.getByRole("button", { name: "Mark all as read" });
  const contentRight = await rightEdge(markAll);
  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows.first()).toBeVisible();

  const offsets = new Set<number>();
  const titleLines = new Set<number>();
  for (const row of await rows.all()) {
    const box = await row.boundingBox();
    const title = await row.getByRole("link").first().boundingBox();
    const date = await row.locator("time").boundingBox();
    const company = await row
      .getByText("Discord", { exact: true })
      .boundingBox();
    const markAsRead = row.getByRole("button", { name: "Mark as read" });
    const button = await markAsRead.boundingBox();
    if (!box || !title || !date || !company || !button) {
      throw new Error(
        "a vacancy row has no title, company, date or Mark as read",
      );
    }

    expect(company.y + company.height).toBeLessThanOrEqual(date.y);
    expect(date.y + date.height).toBeLessThanOrEqual(title.y);
    expect(
      Math.abs((await rightEdge(markAsRead)) - contentRight),
    ).toBeLessThanOrEqual(1);
    offsets.add(Math.round(button.y - box.y));
    titleLines.add(Math.round(title.height / 24));
  }
  // The board has titles of one line and of several, and the button did not move.
  expect(titleLines.size).toBeGreaterThan(1);
  expect([...offsets]).toHaveLength(1);
});

// Task vacancy-actions-gap: the buttons were 4 px apart, and a finger going for Mark as
// read sometimes hit Favorite. 16 px turned out too much, so 8 px here and in the header
// (task button-gap-8px). Favorites has the widest set, three buttons.
test("on a phone the buttons of a vacancy row and of the header are 8 px apart", async ({
  page,
}) => {
  await addDiscord(page);
  await page.goto("/");
  const saved = page.waitForResponse(
    (response) => response.request().headers()["next-action"] !== undefined,
  );
  await page.getByRole("button", { name: "Favorite" }).first().click();
  await (await saved).finished();

  await onEveryPhone(page, async () => {
    for (const [path, count] of [
      ["/", 2],
      ["/?tab=favorites", 3],
    ] as const) {
      await page.goto(path);
      const row = page.getByRole("main").getByRole("listitem").first();
      const buttons = row.getByRole("button");
      await expect(buttons).toHaveCount(count);

      await expectButtonGap(buttons, 8);
      // Add company and Menu; locally there is no Sign out.
      const headerButtons = page.getByRole("banner").getByRole("button");
      await expect(headerButtons).toHaveCount(2);
      await expectButtonGap(headerButtons, 8);

      const firstLeft = (await buttons.first().boundingBox())?.x ?? NaN;
      expect(await rightEdge(row.locator("time"))).toBeLessThan(firstLeft);
      await expectNoSideScroll(page);
    }
  });
});

// Task company-card-actions-mobile: Check now and the five icons stood in one line,
// wider than the card. At 390 px the last icon stuck out of the card, and in Ukrainian,
// where Check now is longer, almost all of Delete was past the edge of the screen.
test("on a phone the buttons of a company card fit in it, the icons under Check now", async ({
  page,
}) => {
  await addDiscord(page);

  await onEveryPhone(page, async () => {
    await page.goto("/companies");

    // Check now, Find pages, Mark all as read, Mark all as unread, Edit, Delete.
    const card = companyCard(page, "Discord");
    const buttons = card.getByRole("button");
    await expect(buttons).toHaveCount(6);

    const cardRight = await rightEdge(card);
    const tops: number[] = [];
    for (const button of await buttons.all()) {
      expect(await rightEdge(button)).toBeLessThan(cardRight);
      tops.push((await button.boundingBox())?.y ?? NaN);
    }
    await expectNoSideScroll(page);

    const [checkNow, ...icons] = tops;
    expect(new Set(icons).size).toBe(1);
    expect(icons[0]).toBeGreaterThan(checkNow);
  });
});

/** Every two neighbours in a line of buttons are `gap` px apart, within half a pixel. */
async function expectButtonGap(
  buttons: ReturnType<Page["locator"]>,
  gap: number,
): Promise<void> {
  const [first, ...others] = await buttons.all();
  let previousRight = await rightEdge(first);
  for (const button of others) {
    const left = (await button.boundingBox())?.x ?? NaN;
    expect(left - previousRight).toBeCloseTo(gap, 0);
    previousRight = await rightEdge(button);
  }
}

async function rightEdge(
  locator: ReturnType<Page["locator"]>,
): Promise<number> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("the element is not visible");
  return box.x + box.width;
}
