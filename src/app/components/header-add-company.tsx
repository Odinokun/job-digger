"use client";

import { Plus } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { AddCompanyDialog } from "@/app/companies/add-company-dialog";
import { checkCompanyNowAction } from "@/app/companies/actions";
import type { CareerPlatform } from "@/lib/companies/platform";

import { IconButton } from "./icon-button";
import { useActionFailedToast } from "./use-action-failed-toast";
import { useCompaniesRevision } from "./companies-revision";

/**
 * The header's Add company button and the modal it opens (task
 * header-add-company). The modal opens from any page and stays on the current one
 * after Save.
 *
 * The button has the same size and style as Mark all as read on the Jobs page.
 * On a phone it is a plus sign only, to leave room for the menu and the check
 * indicator.
 *
 * The header is not a list. A new company goes to the Companies page through the
 * revision counter, and only the first check runs here, as on the Companies page
 * without a button; the action's response updates the header counters.
 */
interface HeaderAddCompanyProps {
  platformLabels: Record<CareerPlatform, string>;
}

export function HeaderAddCompany({ platformLabels }: HeaderAddCompanyProps) {
  const t = useTranslations("Nav");
  const showActionFailed = useActionFailedToast();
  const { bump } = useCompaniesRevision();

  const handleAdded = useCallback(
    (added: unknown, firstCheck: string | null) => {
      if (added !== null) {
        bump();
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
    [bump, showActionFailed],
  );

  return (
    <AddCompanyDialog
      tab="all"
      onAdded={handleAdded}
      onSourceAdded={bump}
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
