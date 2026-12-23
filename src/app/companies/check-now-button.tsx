"use client";

import { Button, Spinner, toast, Tooltip } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useTransition } from "react";

import { useCheckStatus } from "@/app/components/check-status-provider";
import { TOOLTIP_DELAY_MS } from "@/app/components/icon-button";
import { useActionFailedToast } from "@/app/components/use-action-failed-toast";
import {
  isTrackedCompany,
  type CompaniesTab,
  type CompanyListItem,
} from "@/lib/companies/company-list";

import { checkCompanyNowAction } from "./actions";
import { usePageSearchNotice } from "./page-search-notice";

interface CheckNowButtonProps {
  company: CompanyListItem;
  tab: CompaniesTab;
  /**
   * The check has finished: the company row after it, or `null` if the company is no
   * longer in the tab.
   */
  onChecked: (companyId: string, checked: CompanyListItem | null) => void;
  /**
   * Start the check at once, without a click: the first check of a freshly
   * added company (task 5.09) or of a new list of an own page.
   */
  startsCheck?: boolean;
  /**
   * The check above has started, so the request is over. Otherwise a card shown
   * again would repeat it, and a second change of the list would start nothing.
   */
  onCheckStarted?: () => void;
}

/**
 * Check now on a company card: checks all of its sources, and for a company
 * without tracked ones looks for its pages first (task check-now-every-card). The
 * action waits until every source is read, so the button stays in the `isPending`
 * state with a spinner all that time. HeroUI `isPending` only disables the button,
 * so we draw the spinner ourselves (Button docs, the Loading example).
 */
export function CheckNowButton({
  company,
  tab,
  onChecked,
  startsCheck = false,
  onCheckStarted,
}: CheckNowButtonProps) {
  const t = useTranslations("CompaniesPage");
  const showActionFailed = useActionFailedToast();
  const showPageSearch = usePageSearchNotice();
  const [isPending, startCheck] = useTransition();
  const { status } = useCheckStatus();
  // The same work is already going on (src/server/checks/README.md): a general check
  // reads the company's pages, and Find new pages looks for them if it has none.
  const isGeneralCheckRunning = (status?.run ?? null) !== null;
  const isSearchRunning =
    (status?.findingNewPages ?? false) && !isTrackedCompany(company.sources);
  const busyLabel = isGeneralCheckRunning
    ? t("generalCheckRunning")
    : isSearchRunning
      ? t("findNewPagesRunning")
      : null;

  function check() {
    startCheck(async () => {
      const result = await checkCompanyNowAction(company.id, tab);

      if (!result.ok) {
        if (result.reason === "check-running") {
          toast.warning(t("generalCheckRunning"));
        } else if (result.reason === "search-running") {
          toast.warning(t("findNewPagesRunning"));
        } else {
          showActionFailed();
        }
        return;
      }

      onChecked(company.id, result.company);
      if (result.search !== null) {
        showPageSearch({
          companyName: company.name,
          search: result.search,
          company: result.company,
        });
      }
    });
  }

  // A ref, not effect dependencies: Strict Mode in development runs the effect
  // twice, and without it the check would go out as two requests. It is reset once
  // the request is over, ready for the next one.
  const started = useRef(false);
  const latestCheck = useRef(check);
  useEffect(() => {
    latestCheck.current = check;
  });
  useEffect(() => {
    if (!startsCheck) {
      started.current = false;
      return;
    }

    if (!started.current) {
      started.current = true;
      latestCheck.current();
      onCheckStarted?.();
    }
  }, [startsCheck, onCheckStarted]);

  const button = (
    <Button
      size="sm"
      variant="secondary"
      isDisabled={busyLabel !== null}
      isPending={isPending}
      onPress={check}
    >
      {({ isPending: isChecking }) => (
        <>
          {isChecking ? <Spinner color="current" size="sm" /> : null}
          {t("checkNow")}
        </>
      )}
    </Button>
  );

  if (busyLabel === null) {
    return button;
  }

  // A disabled button gets no hover, so a wrapper holds the tooltip
  // (HeroUI docs, Tooltip.Trigger).
  return (
    <Tooltip delay={TOOLTIP_DELAY_MS}>
      <Tooltip.Trigger>{button}</Tooltip.Trigger>
      <Tooltip.Content>
        <p>{busyLabel}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}
