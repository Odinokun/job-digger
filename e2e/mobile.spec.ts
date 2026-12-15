import { expect, test, type Page } from "@playwright/test";

import { resetDatabase } from "./database.ts";
import { companyCard } from "./locators.ts";

/**
 * Phone (UI audit, A1): at 390 px no page is wider than the screen, and the menu
 * hides behind a burger. Before, the header menu and a card with a long address
 * stretched the page to 413-484 px, and it scrolled sideways.
 *
 * A long address with filters, like real sources have (mozilla.org, Sigma): it has
 * to be cut with "…" inside the card rather than pull the card past the edge.
 */

test.use({ viewport: { width: 390, height: 844 } });
test.beforeAll(resetDatabase);

const LONG_CAREER_PAGE =
  "acme.example/careers/listings/?direction=engineering&location=north-america%2Ceurope&seniority=senior%2Clead&workplace=remote";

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

  await page.goto("/companies?tab=not-tracked");
  await expect(companyCard(page, "Acme")).toBeVisible();
  await expectNoSideScroll(page);

  for (const path of ["/", "/companies", "/history", "/settings"]) {
    await page.goto(path);
    await expectNoSideScroll(page);
  }

  // The header menu is not visible on a phone - only the burger; navigating closes the panel.
  await expect(
    page.getByRole("navigation", { name: "Main" }).first(),
  ).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await menu.getByRole("link", { name: "History" }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(menu).toBeHidden();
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

  // The first check runs right after Save; the Discord board has 26 vacancies with
  // both short and long titles.
  // The header menu is hidden behind the burger here, so the end of the check is read
  // from the company card.
  await page.goto("/companies");
  await expect(
    companyCard(page, "Discord").getByText(/Last checked/),
  ).toBeVisible({ timeout: 15_000 });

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

async function rightEdge(
  locator: ReturnType<Page["locator"]>,
): Promise<number> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("the element is not visible");
  return box.x + box.width;
}
