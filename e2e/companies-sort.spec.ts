import { expect, test, type Page } from "@playwright/test";

import { resetDatabase } from "./database.ts";

/**
 * Sorting company cards (task companies-sorting). Companies have a site only: without
 * a career page they live on Not tracked, and the app goes nowhere.
 */

const COMPANY_TITLES = /^(Alpha|Bravo|Charlie) Sort$/;

test.beforeAll(resetDatabase);

async function addCompany(page: Page, name: string) {
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add company" });

  await dialog
    .getByLabel("Company website")
    .fill(`${name.toLowerCase().replace(" ", "-")}.example`);
  await dialog.getByLabel("Company name").fill(name);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

test("company cards sort by name or by date added, and the choice is remembered", async ({
  page,
}) => {
  const titles = page.getByRole("heading", { level: 3, name: COMPANY_TITLES });
  const byName = page.getByRole("radio", { name: "A-Z" });
  const recent = page.getByRole("radio", { name: "Recently added" });
  const tabs = page.getByRole("navigation", { name: "Company lists" });

  await page.goto("/companies?tab=not-tracked");
  // Nothing to sort yet.
  await expect(recent).toHaveCount(0);

  await addCompany(page, "Charlie Sort");
  await addCompany(page, "Alpha Sort");
  await expect(titles).toHaveText(["Alpha Sort", "Charlie Sort"]);
  await expect(byName).toBeChecked();

  await recent.click();
  await expect(recent).toBeChecked();
  await expect(titles).toHaveText(["Alpha Sort", "Charlie Sort"]);

  // A new company takes its place in the chosen order at once.
  await addCompany(page, "Bravo Sort");
  await expect(titles).toHaveText(["Bravo Sort", "Alpha Sort", "Charlie Sort"]);

  // The choice is kept on other tabs and after a reload.
  await tabs.getByRole("link", { name: /^All/ }).click();
  await expect(page).toHaveURL(/tab=all/);
  await expect(recent).toBeChecked();
  await expect(titles).toHaveText(["Bravo Sort", "Alpha Sort", "Charlie Sort"]);

  await page.reload();
  await expect(recent).toBeChecked();
  await expect(titles).toHaveText(["Bravo Sort", "Alpha Sort", "Charlie Sort"]);

  // Sorting keeps the search.
  await page.getByRole("button", { name: "Search companies" }).click();
  await page.getByRole("searchbox", { name: "Company name" }).fill("a sort");
  await expect(titles).toHaveText(["Alpha Sort"]);
  await page.getByRole("searchbox", { name: "Company name" }).fill("sort");
  await expect(titles).toHaveText(["Bravo Sort", "Alpha Sort", "Charlie Sort"]);

  await byName.click();
  await expect(titles).toHaveText(["Alpha Sort", "Bravo Sort", "Charlie Sort"]);
  await expect(page).toHaveURL(/q=sort/);
});
