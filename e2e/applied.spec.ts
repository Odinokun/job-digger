import { expect, test } from "@playwright/test";

import { resetDatabase } from "./database.ts";
import { companyCard, vacancyRow } from "./locators.ts";

/**
 * The Applied mark on Favorites (task vacancy-applied-button). The board is the saved
 * Discord one on the fake server, as in vacancies.spec.ts.
 */

const TITLE = "Account Executive, Mobile Gaming & Apps";

test.beforeAll(resetDatabase);

test("a favorite can be marked as applied, and the mark survives removing the star", async ({
  page,
}) => {
  await page.goto("/companies");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add company" });
  await dialog.getByLabel("Company website").fill("discord.com");
  await dialog.getByLabel("Company name").fill("Discord");
  await dialog
    .getByRole("textbox", { name: "Address" })
    .fill("job-boards.greenhouse.io/discord");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    companyCard(page, "Discord").getByText(/Last checked/),
  ).toBeVisible({ timeout: 15_000 });

  const row = vacancyRow(page, TITLE);
  const title = row.getByRole("link", { name: TITLE });
  const markApplied = row.getByRole("button", { name: "Mark as applied" });
  const removeApplied = row.getByRole("button", {
    name: "Remove applied mark",
  });
  const tabs = page.getByRole("navigation", { name: "Job lists" });

  // Unread does not offer the mark.
  await page.goto("/");
  await expect(row).toBeVisible();
  await expect(markApplied).toHaveCount(0);

  await row.getByRole("button", { name: "Favorite" }).click();
  await tabs.getByRole("link", { name: /^Favorites/ }).click();
  await expect(title).not.toHaveClass(/text-muted/);

  // The mark shows before the server answers, and a reload would abort the action.
  const saved = page.waitForResponse(
    (response) => response.request().headers()["next-action"] !== undefined,
  );
  await markApplied.click();
  await expect(title).toHaveClass(/text-muted/);
  await (await saved).finished();

  await page.reload();
  await expect(removeApplied).toBeVisible();
  await expect(title).toHaveClass(/text-muted/);

  // Other tabs neither show the mark nor offer to remove it.
  await tabs.getByRole("link", { name: /^All/ }).click();
  await expect(row).toBeVisible();
  await expect(removeApplied).toHaveCount(0);
  await expect(title).not.toHaveClass(/text-muted/);

  // Off the list and back: still applied.
  await row.getByRole("button", { name: "Remove from Favorites" }).click();
  await row.getByRole("button", { name: "Favorite", exact: true }).click();
  await tabs.getByRole("link", { name: /^Favorites/ }).click();
  await expect(title).toHaveClass(/text-muted/);

  await removeApplied.click();
  await expect(markApplied).toBeVisible();
  await expect(title).not.toHaveClass(/text-muted/);
});
