"use client";

import { toast } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";

import type { CompanyListItem } from "@/lib/companies/company-list";
import type { PageSearchResult } from "@/server/checks/check-company";

/**
 * How long the notification stays - as long as the summary of a general check
 * (`check-summary.tsx`): the search takes a while, and the user may be looking
 * elsewhere when it ends.
 */
const NOTICE_TIMEOUT_MS = 20_000;

/** The texts for a company that still has nothing to read. */
const TEXT_KEYS = {
  not_found: "findPages.nothingNew",
  unsupported: "pageSearch.unsupported",
  check_failed: "pageSearch.checkFailed",
  possible_page: "pageSearch.possiblePage",
} as const satisfies Record<NonNullable<PageSearchResult["status"]>, string>;

export interface PageSearchNotice {
  /** The company the search was for: several may be running at once. */
  companyName: string;
  search: PageSearchResult;
  /** The company row after the search, or `null`: it is no longer in the tab. */
  company: CompanyListItem | null;
}

/**
 * The notification about the page search Check now runs for a company without
 * tracked pages (task check-now-every-card). The list alone does not tell how it
 * ended: a found page takes the card away from Not tracked, and when nothing is
 * found, the status on the card may be the same as before.
 */
export function usePageSearchNotice(): (notice: PageSearchNotice) => void {
  const t = useTranslations("CompaniesPage");

  return useCallback(
    ({ companyName, search, company }: PageSearchNotice) => {
      if (search.status === null) {
        toast.success(companyName, {
          description: t("pageSearch.found", { count: search.pages }),
          timeout: NOTICE_TIMEOUT_MS,
        });
        return;
      }

      // An own page of the company site is found but not saved
      // (src/server/discovery/README.md), so the card does not show its address.
      const isNotSaved =
        search.status === "unsupported" && company?.sources.length === 0;

      toast(companyName, {
        description: t(
          isNotSaved
            ? "pageSearch.unsupportedNotSaved"
            : TEXT_KEYS[search.status],
        ),
        variant: search.status === "check_failed" ? "warning" : "default",
        timeout: NOTICE_TIMEOUT_MS,
      });
    },
    [t],
  );
}
