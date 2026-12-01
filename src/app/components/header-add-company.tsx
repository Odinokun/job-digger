"use client";

import { Plus } from "@gravity-ui/icons";
import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { AddCompanyDialog } from "@/app/companies/add-company-dialog";
import { checkCompanyNowAction } from "@/app/companies/actions";
import type { CareerPlatform } from "@/lib/companies/platform";

import { IconButton } from "./icon-button";
import { useActionFailedToast } from "./use-action-failed-toast";

/**
 * The header's Add company button and the modal it opens (task
 * header-add-company). The modal opens from any page and stays on the current one
 * after Save.
 *
 * The header is not a list, so the rows that come back from the modal have
 * nowhere to go: only the first check matters. It starts the way it does on the
 * Companies page when the card is not shown - without a button; the action's
 * response updates the header counters.
 */
interface HeaderAddCompanyProps {
  platformLabels: Record<CareerPlatform, string>;
}

// The header has no list to update after a source is added to an existing company.
const ignoreSourceAdded = () => {};

export function HeaderAddCompany({ platformLabels }: HeaderAddCompanyProps) {
  const t = useTranslations("Nav");
  const showActionFailed = useActionFailedToast();

  const handleAdded = useCallback(
    (_added: unknown, firstCheck: string | null) => {
      if (firstCheck === null) {
        return;
      }

      void checkCompanyNowAction(firstCheck, "all").then((result) => {
        if (!result.ok && result.reason !== "check-running") {
          showActionFailed();
        }
      });
    },
    [showActionFailed],
  );

  return (
    <AddCompanyDialog
      tab="all"
      onAdded={handleAdded}
      onSourceAdded={ignoreSourceAdded}
      platformLabels={platformLabels}
      renderTrigger={(open) => (
        <IconButton variant="secondary" label={t("addCompany")} onPress={open}>
          <Plus />
        </IconButton>
      )}
    />
  );
}
