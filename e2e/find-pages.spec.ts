import { expect, test } from "@playwright/test";
import { drizzle } from "drizzle-orm/node-postgres";

import { normalizedSourceUrl } from "../src/server/db/testing/career-source-values.ts";
import { careerSources, companies } from "../src/server/db/schema.ts";
import { seedSystemUser } from "../src/server/db/system-user.ts";
import { resetDatabase } from "./database.ts";
import { e2eDatabaseUrl } from "./env.ts";
import { companyCard } from "./locators.ts";

/**
 * The main scenario of stage 5 (task 5.12): from a company's main address to
 * vacancies in Unread through Find pages (src/server/discovery/README.md).
 *
 * The stage's definition of done: written at its start and red until the stage was
 * finished. Task 5.11 removed the `@pending` tag - now it is an ordinary scenario.
 *
 * The company site is `acme.example` on the fake web server
 * (src/server/http/testing/README.md): a home page with a Careers link to the Lever
 * board `leverdemo`, saved in stage 3. The `.example` domain is reserved (RFC 2606),
 * so even without the fake server a request would go nowhere.
 */

const SITE = "acme.example";
const BOARD = { url: "jobs.lever.co/leverdemo", platform: "Lever", jobs: 10 };

test.beforeAll(resetDatabase);

test("Find pages turns a company site into tracked vacancies", async ({
  page,
}) => {
  // The search walks the site and trial-reads the findings, then the first check
  // runs: the default 30 s may not be enough.
  test.setTimeout(60_000);

  await page.goto("/companies");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add company" });

  await dialog.getByLabel("Company website").fill(SITE);
  await dialog.getByRole("button", { name: "Find pages" }).click();

  // Findings are shown already trial-read: the platform, the address and the
  // vacancy count.
  const found = dialog
    .getByRole("list", { name: "Found pages" })
    .getByRole("listitem")
    .filter({ hasText: BOARD.url });
  await expect(found).toBeVisible({ timeout: 30_000 });
  await expect(found).toContainText(BOARD.platform);
  await expect(found).toContainText(`${BOARD.jobs} vacancies`);

  // The search fills in the company name itself; it can be changed.
  await expect(dialog.getByLabel("Company name")).not.toHaveValue("");

  // A finding's address can be opened to check it (task 6.15): a link in a new
  // tab.
  const link = found.getByRole("link", { name: BOARD.url });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");

  // The company site links to the board, so it goes straight into the career
  // pages list (task career-pages-multi-add): nothing to choose.
  await expect(found).toContainText("In the list");
  await expect(dialog.getByRole("textbox", { name: "Address" })).toHaveValue(
    `https://${BOARD.url}`,
  );
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // Save starts the company's first check right away (item 7): vacancies appear
  // without Check all.
  const jobsLink = page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: /^Jobs/ });
  await expect(jobsLink).toHaveText(`Jobs ${BOARD.jobs}`, { timeout: 30_000 });

  await jobsLink.click();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(
    BOARD.jobs,
  );
});

test("a tracked company searches for pages from its card without offering its own", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await resetDatabase();

  const db = drizzle(e2eDatabaseUrl);
  try {
    const user = await seedSystemUser(db);
    const [company] = await db
      .insert(companies)
      .values({
        userId: user.id,
        name: "Acme",
        url: `https://${SITE}`,
        normalizedUrl: SITE,
      })
      .returning();
    await db.insert(careerSources).values({
      companyId: company.id,
      url: `https://${BOARD.url}`,
      normalizedUrl: normalizedSourceUrl(`https://${BOARD.url}`),
      platform: "lever",
    });
  } finally {
    await db.$client.end();
  }

  await page.goto("/companies");
  const card = companyCard(page, "Acme");
  // Task find-pages-on-every-card: a magnifier next to Check now.
  await expect(card.getByRole("button", { name: "Check now" })).toBeVisible();
  await card.getByRole("button", { name: "Find pages" }).click();

  const dialog = page.getByRole("dialog", { name: "Find pages for Acme" });
  // The site leads only to the board the company already has.
  await expect(dialog).toContainText("No new career pages found.", {
    timeout: 30_000,
  });
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("a page found from a card is ticked and saved to the company", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await resetDatabase();

  // The company tracks another board, so the Lever board its site links to is
  // a new finding.
  const ghost = "https://job-boards.greenhouse.io/ghost";
  const db = drizzle(e2eDatabaseUrl);
  try {
    const user = await seedSystemUser(db);
    const [company] = await db
      .insert(companies)
      .values({
        userId: user.id,
        name: "Acme",
        url: `https://${SITE}`,
        normalizedUrl: SITE,
      })
      .returning();
    await db.insert(careerSources).values({
      companyId: company.id,
      url: ghost,
      normalizedUrl: normalizedSourceUrl(ghost),
      platform: "greenhouse",
    });
  } finally {
    await db.$client.end();
  }

  await page.goto("/companies");
  const card = companyCard(page, "Acme");
  await card.getByRole("button", { name: "Find pages" }).click();

  const dialog = page.getByRole("dialog", { name: "Find pages for Acme" });
  // A real checkbox: HeroUI renders the input only inside `Checkbox.Content`,
  // and without it the box was drawn but could not be ticked. The click goes to
  // the drawn box (the `label`): the `<input>` itself is hidden under it.
  const found = dialog
    .getByRole("list", { name: "Found pages" })
    .getByRole("listitem")
    .filter({ hasText: BOARD.url });
  const choose = found.getByRole("checkbox", {
    name: `Choose https://${BOARD.url}`,
  });
  await expect(choose).toHaveCount(1, { timeout: 30_000 });
  await found.locator("label").click();
  await expect(choose).toBeChecked();

  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText(`https://${BOARD.url}`);
});

test("Check now finds a page for a company without one and moves it to Tracked", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await resetDatabase();

  const db = drizzle(e2eDatabaseUrl);
  try {
    const user = await seedSystemUser(db);
    await db.insert(companies).values({
      userId: user.id,
      name: "Acme",
      url: `https://${SITE}`,
      normalizedUrl: SITE,
    });
  } finally {
    await db.$client.end();
  }

  await page.goto("/companies?tab=not-tracked");
  const card = companyCard(page, "Acme");
  await card.getByRole("button", { name: "Check now" }).click();

  // The card leaves the tab, so the notification says where the company went.
  await expect(
    page.getByText("1 career page found. The company is now in Tracked."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(card).toBeHidden();

  // The found board has been read in the same action.
  await expect(
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Jobs/ }),
  ).toHaveText(`Jobs ${BOARD.jobs}`);
  await page.getByRole("link", { name: "Tracked (1)", exact: true }).click();
  await expect(card).toContainText(`https://${BOARD.url}`);
  await expect(card).toContainText(`${BOARD.jobs} vacancies`);
});
