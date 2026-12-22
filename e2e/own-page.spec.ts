import { expect, test, type Locator, type Page } from "@playwright/test";
import { drizzle } from "drizzle-orm/node-postgres";

import { careerSources } from "../src/server/db/schema.ts";
import { resetDatabase } from "./database.ts";
import { e2eDatabaseUrl } from "./env.ts";
import { companyCard } from "./locators.ts";

/**
 * An own career page by recipe (task 6.21): a page nothing can read becomes a
 * vacancy list when a person confirms which links on it are vacancies.
 *
 * `kinggroup.io/vacancies/tech` is the real kinggroup page on Framer, saved in the
 * fake web server (src/server/http/testing): 10 vacancies as `./design/<slug>` links.
 */

test.beforeEach(resetDatabase);

test("an own career page is read as a list after the user confirms its links", async ({
  page,
}) => {
  // After the confirmation the company's first check runs.
  test.setTimeout(60_000);

  await page.goto("/companies");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const addDialog = page.getByRole("dialog", { name: "Add company" });
  await addDialog
    .getByLabel("Company website")
    .fill("kinggroup.io/vacancies/tech");
  await addDialog.getByLabel("Company website").blur();
  await expect(addDialog.getByRole("textbox", { name: "Address" })).toHaveValue(
    "kinggroup.io/vacancies/tech",
  );
  await addDialog.getByRole("button", { name: "Save" }).click();
  await expect(addDialog).toBeHidden();

  // Nothing can read the page - the company is on Not tracked.
  await page
    .getByRole("navigation", { name: "Company lists" })
    .getByRole("link", { name: /^Not tracked/ })
    .click();
  const card = companyCard(page, "Kinggroup");
  await card.getByRole("button", { name: "Read as list" }).click();

  // The dialog shows what it found on the page: a group of 10 links and the titles.
  const dialog = page.getByRole("dialog", { name: "Read the page as a list" });
  const group = dialog.getByRole("radio", { name: "10 links" });
  await expect(group).toBeChecked({ timeout: 15_000 });
  await expect(dialog).toContainText("DevOps Engineer");

  await dialog.getByRole("button", { name: "Read these" }).click();
  await expect(dialog).toBeHidden();

  // The company left Not tracked - the card disappears at once, without a reload.
  // Before, it stayed with the unread page note, even though the tab counts had
  // already updated.
  await expect(card).toBeHidden();

  // The company is tracked now, and the first check brings vacancies.
  const jobsLink = page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: /^Jobs/ });
  await expect(jobsLink).toHaveText("Jobs 10", { timeout: 30_000 });

  await jobsLink.click();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(10);
  await expect(
    page.getByRole("link", { name: "React Native developer" }),
  ).toHaveAttribute(
    "href",
    "https://kinggroup.io/vacancies/design/react-native-developer",
  );
});

/**
 * A company read by one of the two groups of links on the saved ncube.com/career:
 * "12 links" are its vacancies, "1 link" is a whitepaper, so a wrong choice can be
 * made and fixed. Returns the card on All after the first check.
 */
async function addNcube(
  page: Page,
  links: "12 links" | "1 link",
): Promise<Locator> {
  await page.goto("/companies?tab=all");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const addDialog = page.getByRole("dialog", { name: "Add company" });
  await addDialog.getByLabel("Company website").fill("ncube.com/career");
  await addDialog.getByLabel("Company website").blur();
  await expect(addDialog.getByRole("textbox", { name: "Address" })).toHaveValue(
    "ncube.com/career",
  );
  await addDialog.getByRole("button", { name: "Save" }).click();
  await expect(addDialog).toBeHidden();

  const card = companyCard(page, "Ncube");
  await card.getByRole("button", { name: "Read as list" }).click();
  const dialog = page.getByRole("dialog", { name: "Read the page as a list" });
  await dialog.getByText(links, { exact: true }).click({ timeout: 15_000 });
  await dialog.getByRole("button", { name: "Read these" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText(
    links === "12 links" ? "12 vacancies" : "1 vacancy",
    { timeout: 30_000 },
  );

  return card;
}

/** Opens Edit on the card and loads the lists of the career page. */
async function openLists(page: Page, card: Locator) {
  await card.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit company" });
  const source = edit
    .getByRole("listitem")
    .filter({ hasText: "ncube.com/career" });
  await source.getByRole("button", { name: "Edit career page" }).click();
  await source.getByRole("button", { name: "Change list" }).click();
  await expect(source.getByRole("radio")).toHaveCount(2, { timeout: 15_000 });

  return { edit, source };
}

// Task change-list-placement.
test("a wrong list is fixed in Edit, not on the card", async ({ page }) => {
  // Two checks run: by the wrong list and by the right one.
  test.setTimeout(90_000);

  const card = await addNcube(page, "1 link");

  // The page is read now, so the card asks for nothing.
  await expect(card.getByRole("button", { name: "Change list" })).toHaveCount(
    0,
  );

  // The list read now is selected, not the likely one: otherwise Save would
  // change it for a person who only looked.
  const { edit, source } = await openLists(page, card);
  await expect(
    source.getByRole("radio", { name: "1 link", exact: true }),
  ).toBeChecked();

  await source.getByText("12 links", { exact: true }).click();
  await source.getByRole("button", { name: "Done" }).click();
  await expect(source).toContainText("The list changes when you save");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();

  // Save starts a check by the new list, though this card has already had its
  // first check.
  await expect(card).toContainText("12 vacancies", { timeout: 30_000 });
});

test("a list that stopped working is fixed from Needs attention", async ({
  page,
}) => {
  // Three checks run: by the list, by the outdated one and by the new one.
  test.setTimeout(90_000);

  const card = await addNcube(page, "12 links");

  // The site was redone: no link matches the saved list any more. The next failure
  // is the second in a row, and the company needs attention.
  const db = drizzle(e2eDatabaseUrl);
  try {
    await db.update(careerSources).set({
      vacancyLinkPrefix: "ncube.com/vacancies/",
      consecutiveFailures: 1,
    });
  } finally {
    await db.$client.end();
  }
  await card.getByRole("button", { name: "Check now" }).click();
  await expect(card).toContainText("Has errors", { timeout: 30_000 });
  await page
    .getByRole("navigation", { name: "Company lists" })
    .getByRole("link", { name: /^Needs attention/ })
    .click();

  // The page has no such list, so nothing is selected.
  const { edit, source } = await openLists(page, card);
  await expect(source.getByRole("radio", { checked: true })).toHaveCount(0);
  await source.getByText("12 links", { exact: true }).click();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();

  // The card checks itself by the new list and leaves the tab. Before, the check
  // ran without the card, and it kept the old failure until a reload.
  await expect(card).toHaveCount(0, { timeout: 30_000 });
});
