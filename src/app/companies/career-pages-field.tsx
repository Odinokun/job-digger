"use client";

import { Plus, TrashBin } from "@gravity-ui/icons";
import { Button, FieldError, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useState, type ClipboardEvent } from "react";

import { IconButton } from "@/app/components/icon-button";
import { InfoHint } from "@/app/components/info-hint";
import {
  repeatedRows,
  splitPastedAddresses,
} from "@/lib/companies/career-page-rows";
import type { CompanySource } from "@/lib/companies/company-list";
import { knownAtsName } from "@/lib/companies/known-ats";
import { detectPlatform } from "@/lib/companies/platform";
import { normalizeCompanyUrl } from "@/lib/companies/url";

import { URL_ERROR_KEYS } from "./url-errors";

/** One row of the list: an address and its label. */
export interface CareerPageRow {
  /** A React key: rows are added and removed, so the index will not do. */
  key: number;
  url: string;
  label: string;
}

let lastRowKey = 0;

/** A new row, empty or with an address from Find pages or the suggestion. */
export function careerPageRow(url = "", label = ""): CareerPageRow {
  lastRowKey += 1;

  return { key: lastRowKey, url, label };
}

/** Whether the list has at least one address, blank rows aside. */
export function hasCareerPage(rows: CareerPageRow[]): boolean {
  return rows.some((row) => row.url.trim() !== "");
}

interface CareerPagesFieldProps {
  rows: CareerPageRow[];
  onChange: (rows: CareerPageRow[]) => void;
  /** "Career pages" in Add, "Add career pages" in Edit under the existing ones. */
  heading: string;
  /** The explanation behind the ⓘ next to the heading. */
  hint: string;
  platformLabels: Record<CompanySource["platform"], string>;
  /**
   * A refusal the parent knows about for a row, by its index: the server's
   * answer after Save, or a page the company already has.
   */
  rowError?: (index: number) => string | null;
}

/**
 * The career pages list of the Add and Edit modals (task
 * career-pages-multi-add): one row per page, an address and a label, and a
 * button that adds a row.
 *
 * A row is added by the button only, never by Enter or Tab: the author often
 * works from a phone, where there is no Tab and Enter is the keyboard's "Go".
 * Pasting several addresses into one field gives each its own row.
 *
 * Every row sends `sourceUrl` and `sourceLabel`, a blank one too, so the two
 * lists in `FormData` pair up by position (`readSourceRows` in `actions.ts`).
 * That is why a row without an address keeps a hidden empty label.
 */
export function CareerPagesField({
  rows,
  onChange,
  heading,
  hint,
  platformLabels,
  rowError,
}: CareerPagesFieldProps) {
  const t = useTranslations("CompaniesPage.careerPages");
  const tShared = useTranslations("CompaniesPage");
  const tUrlError = useTranslations("CompaniesPage.urlErrors");
  // Rows whose address was checked when focus left them: an address is not
  // refused while it is being typed. Editing the row takes it out again.
  const [checked, setChecked] = useState<number[]>([]);
  const repeated = repeatedRows(rows.map((row) => row.url));

  function changeRow(key: number, change: Partial<CareerPageRow>) {
    if (change.url !== undefined) {
      setChecked((current) => current.filter((item) => item !== key));
    }

    onChange(
      rows.map((row) => (row.key === key ? { ...row, ...change } : row)),
    );
  }

  function removeRow(key: number) {
    onChange(rows.filter((row) => row.key !== key));
  }

  function pasteInto(row: CareerPageRow, event: ClipboardEvent) {
    const addresses = splitPastedAddresses(event.clipboardData.getData("text"));

    // One address is an ordinary paste: the field takes it itself.
    if (addresses.length < 2) {
      return;
    }

    event.preventDefault();
    // The first address replaces what the row had, keeping its label; the rest
    // come right after it, so the order of the pasted column stays.
    onChange(
      rows.flatMap((current) =>
        current.key === row.key
          ? [
              { ...current, url: addresses[0] },
              ...addresses.slice(1).map((url) => careerPageRow(url)),
            ]
          : [current],
      ),
    );
  }

  function errorFor(row: CareerPageRow, index: number): string | null {
    if (checked.includes(row.key) && row.url.trim() !== "") {
      const normalized = normalizeCompanyUrl(row.url.trim());

      if (!normalized.ok) {
        return tUrlError(URL_ERROR_KEYS[normalized.reason]);
      }
    }

    if (repeated.has(index)) {
      return t("repeated");
    }

    return rowError?.(index) ?? null;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <span className="text-sm font-semibold">{heading}</span>
        <InfoHint label={t("about")}>{hint}</InfoHint>
      </div>

      <ul className="flex flex-col gap-4">
        {rows.map((row, index) => {
          const error = errorFor(row, index);
          const platform = platformName(row.url, platformLabels);

          return (
            <li key={row.key} className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <TextField
                  fullWidth
                  name="sourceUrl"
                  value={row.url}
                  onChange={(url) => changeRow(row.key, { url })}
                  onBlur={() => setChecked((current) => [...current, row.key])}
                  isInvalid={error !== null}
                >
                  <Label>{t("address")}</Label>
                  {/* The platform is recognised while the address is typed,
                      by the same rules the server uses. A page no parser knows
                      gets no tag: it may still turn out to be readable after
                      Save, when its content is looked at (task 5.13). */}
                  <div className="relative">
                    <Input
                      placeholder={t("addressPlaceholder")}
                      onPaste={(event) => pasteInto(row, event)}
                      className={platform === null ? undefined : "pr-28"}
                    />
                    {platform === null ? null : (
                      <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 truncate rounded-full border px-2 py-0.5 text-hint font-semibold text-muted">
                        {platform}
                      </span>
                    )}
                  </div>
                  <FieldError>{error}</FieldError>
                </TextField>

                {/* The label field appears once the row has an address: an
                    empty row stays one field. */}
                {row.url.trim() === "" ? (
                  <input type="hidden" name="sourceLabel" value="" />
                ) : (
                  <TextField
                    fullWidth
                    name="sourceLabel"
                    value={row.label}
                    onChange={(label) => changeRow(row.key, { label })}
                  >
                    <Label>{tShared("sourceLabel")}</Label>
                    <Input />
                  </TextField>
                )}
              </div>

              {/* The same red trash button as next to a saved page in Edit.
                  A single row is not removed: it would leave nowhere to type. */}
              {rows.length > 1 ? (
                <IconButton
                  size="sm"
                  variant="tertiary"
                  label={t("removeRow")}
                  className="mt-7 [--button-fg:var(--color-danger)]"
                  type="button"
                  onPress={() => removeRow(row.key)}
                >
                  <TrashBin />
                </IconButton>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onPress={() => onChange([...rows, careerPageRow()])}
        >
          <Plus />
          {t("addAnother")}
        </Button>
      </div>
    </div>
  );
}

/** The platform name for the tag in a row, or `null` for no tag. */
function platformName(
  url: string,
  labels: CareerPagesFieldProps["platformLabels"],
): string | null {
  const normalized = normalizeCompanyUrl(url.trim());

  if (!normalized.ok) {
    return null;
  }

  const platform = detectPlatform(normalized.url);

  if (platform !== "unsupported") {
    return labels[platform];
  }

  return knownAtsName(url) ?? null;
}
