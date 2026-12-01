"use client";

import { Plus } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { AddCompanyDialog } from "@/app/companies/add-company-dialog";
import { checkCompanyNowAction } from "@/app/companies/actions";
import type { CompanyListItem } from "@/lib/companies/company-list";
import type { CareerPlatform } from "@/lib/companies/platform";

import { useCompaniesBoardLink } from "./companies-board-link";
import { IconButton } from "./icon-button";
import { useActionFailedToast } from "./use-action-failed-toast";

interface HeaderAddCompanyProps {
  platformLabels: Record<CareerPlatform, string>;
}

/**
 * The header's Add company button and the modal it opens (task
 * header-add-company). The modal opens from any page and stays on the current one
 * after Save.
 *
 * The button has the same size and style as Mark all as read on the Jobs page. On a
 * phone it is a plus sign only, to leave room for the menu.
 *
 * On the Companies page the new company goes to the list there
 * (`companies-board-link.tsx`). On the other pages there is no list, so the first
 * check runs from here without a button; the action's response updates the header
 * counters.
 */
export function HeaderAddCompany({ platformLabels }: HeaderAddCompanyProps) {
  const t = useTranslations("Nav");
  const showActionFailed = useActionFailedToast();
  const { tab, getHandlers } = useCompaniesBoardLink();

  const handleAdded = useCallback(
    (added: CompanyListItem | null, firstCheck: string | null) => {
      const board = getHandlers();

      if (board !== null) {
        board.onAdded(added, firstCheck);
        return;
      }

      if (firstCheck === null) {
        return;
      }

      void checkCompanyNowAction(firstCheck, "all").then((result) => {
        if (!result.ok && result.reason !== "check-running") {
          showActionFailed();
        }
      });
    },
    [getHandlers, showActionFailed],
  );

  const handleSourceAdded = useCallback(
    (companyId: string, saved: CompanyListItem | null) => {
      getHandlers()?.onSourceAdded(companyId, saved);
    },
    [getHandlers],
  );

  return (
    <AddCompanyDialog
      tab={tab ?? "all"}
      onAdded={handleAdded}
      onSourceAdded={handleSourceAdded}
      platformLabels={platformLabels}
      renderTrigger={(open) => (
        <>
          <Button
            size="sm"
            variant="secondary"
            className="max-md:hidden"
            onPress={open}
          >
            {t("addCompany")}
          </Button>
          <IconButton
            size="sm"
            variant="secondary"
            label={t("addCompany")}
            className="md:hidden"
            onPress={open}
          >
            <Plus />
          </IconButton>
        </>
      )}
    />
  );
}
