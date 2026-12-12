import { expect, test, type Page } from "@playwright/test";

import { resetDatabase } from "./database.ts";
import { companyCard } from "./locators.ts";

/**
 * Filters and search of the company list on every tab (task companies-filters).
 *
 * The career pages are on addresses the fake server does not know, so they are
 * unsupported and their companies live on Not tracked.
 */

test.beforeAll(resetDatabase);

async function addCompany(page: Page, name: string, careerPage?: string) {
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add company" });

  await dialog
    .getByLabel("Company website")
    .fill(`${name.toLowerCase().replace(" ", "-")}.example`);
  await dialog.getByLabel("Company name").fill(name);
  if (careerPage)
    await dialog.getByRole("textbox", { name: "Address" }).fill(careerPage);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

/** Presses the filters in the select, one after another, and closes it. */
async function toggleFilters(page: Page, ...names: string[]) {
  await page.getByRole("button", { name: "Filter companies" }).click();
  for (const name of names) await page.getByRole("option", { name }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

test("filters narrow every tab together with the search", async ({ page }) => {
  const tabs = page.getByRole("navigation", { name: "Company lists" });
  const filters = page.getByRole("button", { name: "Filter companies" });

  await page.goto("/companies?tab=not-tracked");
  // Nothing to narrow yet.
  await expect(filters).toHaveCount(0);

  await addCompany(page, "Plain Filter");
  await addCompany(page, "Linked Filter", "linked-filter.example/careers");
  await addCompany(page, "Unread Filter", "unread-filter.example/careers");
  await companyCard(page, "Linked Filter")
    .getByText("Link only", { exact: true })
    .click();
  await expect(tabs.getByRole("link", { name: /^Needs/ })).toHaveText(
    "Needs attention (1)",
  );

  // One filter: the list, the tab numbers and the address follow.
  await toggleFilters(page, "Unsupported page");
  await expect(filters).toContainText("Filters (1)");
  await expect(companyCard(page, "Unread Filter")).toBeVisible();
  await expect(companyCard(page, "Linked Filter")).toHaveCount(0);
  await expect(companyCard(page, "Plain Filter")).toHaveCount(0);
  await expect(tabs.getByRole("link", { name: /^Not/ })).toHaveText(
    "Not tracked (1)",
  );
  await expect(page).toHaveURL(/[?&]filter=unsupported$/);

  // A company that does not match does not appear in the list.
  await addCompany(page, "Late Filter");
  await expect(companyCard(page, "Late Filter")).toHaveCount(0);

  // Two filters: both have to be met.
  await toggleFilters(page, "Link only");
  await expect(filters).toContainText("Filters (2)");
  await expect(
    page.getByText("No company on this tab matches the filters."),
  ).toBeVisible();
  // The tab stays where it was although nothing on it matches.
  await expect(tabs.getByRole("link", { name: /^Needs/ })).toHaveText(
    "Needs attention (0)",
  );

  await toggleFilters(page, "Unsupported page");
  await expect(companyCard(page, "Linked Filter")).toBeVisible();
  await expect(companyCard(page, "Unread Filter")).toHaveCount(0);

  // The filter and the search are kept on other tabs and after a reload.
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const field = page.getByRole("searchbox", { name: "Company name" });
  await field.fill("linked");
  await expect(page).toHaveURL(/q=linked&filter=link-only$/);
  await tabs.getByRole("link", { name: /^All/ }).click();
  await expect(page).toHaveURL(/tab=all&q=linked&filter=link-only$/);
  await expect(filters).toContainText("Filters (1)");
  await expect(field).toHaveValue("linked");
  await expect(companyCard(page, "Linked Filter")).toBeVisible();

  await page.reload();
  await expect(filters).toContainText("Filters (1)");
  await expect(field).toHaveValue("linked");

  // Nothing is left without the search and the filter.
  await page.getByRole("button", { name: "Close search" }).click();
  await toggleFilters(page, "Link only");
  await expect(page).toHaveURL(/\/companies\?tab=all$/);
  await expect(tabs.getByRole("link", { name: /^All/ })).toHaveText("All (4)");
  await expect(companyCard(page, "Late Filter")).toBeVisible();
});

test("a filter pressed right after typing keeps the search", async ({
  page,
}) => {
  await page.goto("/companies?tab=all");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("searchbox", { name: "Company name" }).fill("linked");
  await toggleFilters(page, "Link only");

  await expect(page).toHaveURL(/tab=all&q=linked&filter=link-only$/);
});

test("two filters pressed at once are both kept", async ({ page }) => {
  await page.goto("/companies?tab=all");
  await toggleFilters(page, "Link only", "Has errors");

  await expect(page).toHaveURL(/tab=all&filter=link-only,errors$/);
  await page.getByRole("link", { name: "Jobs" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Jobs");
  await page.goBack();
  await expect(
    page.getByRole("button", { name: "Filter companies" }),
  ).toContainText("Filters (2)");
});
