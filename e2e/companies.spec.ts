import { expect, test } from "@playwright/test";

import { companyCard } from "./locators.ts";

/**
 * The full path of a company: add, edit, delete.
 *
 * The final scenario of stage 2. Adding starts from one address (card 2.12): a
 * pasted career page splits itself into the site, the name and the career page.
 *
 * `bosch.com/de/careers/jobs` is not an ATS, so the source gets the "Unsupported
 * page" platform, and the company lives on the Not tracked tab.
 *
 * The E2E database is cleared before the run (`e2e/global-setup.ts`), so Bosch does
 * not meet a company with the same name here and does not trigger a duplicate warning.
 */

test("adds a company from one address, edits it and deletes it", async ({
  page,
}) => {
  await page.goto("/companies");

  // Adding: one pasted address fills in the other fields.
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const addDialog = page.getByRole("dialog", { name: "Add company" });

  await addDialog
    .getByLabel("Company website")
    .fill("bosch.com/de/careers/jobs");
  // The suggestion fires when the address field loses focus.
  await addDialog.getByLabel("Company website").blur();

  await expect(addDialog.getByLabel("Company website")).toHaveValue(
    "bosch.com",
  );
  await expect(addDialog.getByLabel("Company name")).toHaveValue("Bosch");
  await expect(addDialog.getByRole("textbox", { name: "Address" })).toHaveValue(
    "bosch.com/de/careers/jobs",
  );

  await addDialog.getByRole("button", { name: "Save" }).click();
  await expect(addDialog).toBeHidden();

  await page
    .getByRole("navigation", { name: "Company lists" })
    .getByRole("link", { name: "Not tracked" })
    .click();
  await expect(companyCard(page, "Bosch")).toBeVisible();

  // Editing: the new name is visible on the card.
  await companyCard(page, "Bosch")
    .getByRole("button", { name: "Edit" })
    .click();
  const editDialog = page.getByRole("dialog", { name: "Edit company" });

  // Edit opens as text; the pencil opens the name and site for editing.
  await expect(editDialog.getByLabel("Company name")).toHaveCount(0);
  await editDialog
    .getByRole("button", { name: "Edit name and website" })
    .click();
  await editDialog.getByLabel("Company name").fill("Bosch Group");
  await editDialog.getByRole("button", { name: "Done" }).click();
  await expect(editDialog.getByText("Bosch Group")).toBeVisible();
  await editDialog.getByRole("button", { name: "Save" }).click();
  await expect(editDialog).toBeHidden();

  await expect(companyCard(page, "Bosch Group")).toBeVisible();
  await expect(companyCard(page, "Bosch")).toHaveCount(0);

  // "Link only" (task 6.17): the person marks a page nothing can read themselves,
  // and it stops counting as unread. The click goes to the label: HeroUI hides the
  // `<input>` itself under the drawn checkmark.
  const card = companyCard(page, "Bosch Group");
  const linkOnly = card.getByRole("checkbox", { name: "Link only" });
  const linkOnlyLabel = card.getByText("Link only", { exact: true });
  const readAsList = card.getByRole("button", { name: "Read as list" });
  await expect(card).toContainText("1 page not read");
  await expect(readAsList).toBeVisible();
  const labelPlace = await linkOnlyLabel.boundingBox();

  await linkOnlyLabel.click();
  await expect(linkOnly).toBeChecked();
  await expect(card).not.toContainText("page not read");
  // A page kept as a link does not offer to be read (task read-as-list-link-only),
  // and the checkbox stays under the pointer when the button next to it goes.
  await expect(readAsList).toHaveCount(0);
  expect(await linkOnlyLabel.boundingBox()).toEqual(labelPlace);

  // Without the mark the page can be read again. The checkbox is disabled until the
  // previous change is saved, and a click on its label would be lost.
  await expect(linkOnly).toBeEnabled();
  await linkOnlyLabel.click();
  await expect(linkOnly).not.toBeChecked();
  await expect(readAsList).toBeVisible();

  await expect(linkOnly).toBeEnabled();
  await linkOnlyLabel.click();
  await expect(linkOnly).toBeChecked();
  await expect(linkOnly).toBeEnabled();
  await page.reload();
  await expect(linkOnly).toBeChecked();
  await expect(readAsList).toHaveCount(0);

  // Deleting - only after confirmation.
  await companyCard(page, "Bosch Group")
    .getByRole("button", { name: "Delete company" })
    .click();
  const deleteDialog = page.getByRole("alertdialog", {
    name: "Delete this company?",
  });
  await deleteDialog.getByRole("button", { name: "Delete" }).click();
  await expect(deleteDialog).toBeHidden();

  await expect(companyCard(page, "Bosch Group")).toHaveCount(0);
});

// Task career-pages-multi-add: several career pages in one Save, in Add by the
// "Add another page" button and in Edit by pasting a column of addresses.
test("adds and edits a company with several career pages at once", async ({
  page,
}) => {
  await page.goto("/companies?tab=all");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const addDialog = page.getByRole("dialog", { name: "Add company" });

  await addDialog.getByLabel("Company website").fill("manyboards.example");
  await addDialog.getByLabel("Company name").fill("Manyboards");
  const addresses = addDialog.getByRole("textbox", { name: "Address" });
  await addresses.first().fill("job-boards.greenhouse.io/manyboards");
  await addDialog.getByRole("button", { name: "Add another page" }).click();
  await addresses.nth(1).fill("jobs.lever.co/manyboards");
  await addDialog.getByRole("button", { name: "Save" }).click();
  await expect(addDialog).toBeHidden();

  const card = companyCard(page, "Manyboards");
  await expect(card).toContainText("Greenhouse");
  await expect(card).toContainText("Lever");

  await card.getByRole("button", { name: "Edit" }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit company" });
  await editDialog.getByRole("textbox", { name: "Address" }).focus();
  // A pasted column becomes one row per address.
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData(
      "text/plain",
      "jobs.ashbyhq.com/manyboards\napply.workable.com/manyboards",
    );
    document.activeElement?.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
    );
  });
  await expect(
    editDialog.getByRole("textbox", { name: "Address" }),
  ).toHaveCount(2);

  // A page opens for editing by its pencil; Remove only marks it until Save.
  const lever = editDialog
    .getByRole("listitem")
    .filter({ hasText: "jobs.lever.co/manyboards" });
  await lever.getByRole("button", { name: "Edit career page" }).click();
  await lever.getByLabel("Label").fill("Old board");
  await lever.getByRole("button", { name: "Remove page" }).click();
  await expect(lever).toContainText("Removed when you save");
  const greenhouse = editDialog
    .getByRole("listitem")
    .filter({ hasText: "job-boards.greenhouse.io/manyboards" });
  await greenhouse.getByRole("button", { name: "Edit career page" }).click();
  await greenhouse.getByLabel("Label").fill("Main");
  await greenhouse.getByRole("button", { name: "Done" }).click();
  await expect(greenhouse).toContainText("Main");

  await editDialog.getByRole("button", { name: "Save" }).click();
  await expect(editDialog).toBeHidden();

  await expect(card).toContainText("Ashby");
  await expect(card).toContainText("Workable");
  await expect(card).toContainText("Main");
  await expect(card).not.toContainText("Lever");
});

// Task 6.12: the name suggestion arrives when the address field loses focus - that
// is, exactly when focus moves to the name field. Typing right after the click was
// appended to the suggestion ("AcmeAcme Corp").
test("a name typed right after the address replaces the suggestion", async ({
  page,
}) => {
  await page.goto("/companies");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add company" })
    .click();
  const addDialog = page.getByRole("dialog", { name: "Add company" });

  await addDialog.getByLabel("Company website").fill("https://acme.example");
  await addDialog.getByLabel("Company name").click();
  await page.keyboard.type("Acme Corp");

  await expect(addDialog.getByLabel("Company name")).toHaveValue("Acme Corp");
});
