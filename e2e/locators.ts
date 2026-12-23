import type { Locator, Page } from "@playwright/test";

/** A company card in the list - a list item with exactly this name. */
export function companyCard(page: Page, name: string): Locator {
  // `exact`, because the name also appears in the source address (`bosch.com/...`).
  // Inside `main`, because a notification is a list item too, and the one about a
  // page search is titled with the company name.
  return page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });
}

/** A vacancy row - a list item whose name is a link to the original. */
export function vacancyRow(page: Page, title: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: title, exact: true }) });
}
