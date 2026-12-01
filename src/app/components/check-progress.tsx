"use client";

import { Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";

import { useCheckStatus } from "./check-status-provider";

/** "Checking 37/120" with a spinner; nothing while no general check runs. */
function ProgressText() {
  const t = useTranslations("Nav");
  const { status } = useCheckStatus();
  const run = status?.run;

  if (!run) {
    return null;
  }

  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <Spinner color="current" size="sm" />
      {t("checking", { checked: run.checked, total: run.total })}
    </span>
  );
}

/**
 * The general check indicator in the header: "Checking 37/120"
 * (src/server/checks/README.md). The counter is the checked sources including
 * the failed ones. It shows only while a run is active; polling gives the state
 * (`check-status-provider.tsx`), and after Check all its response does, so the
 * indicator appears at once.
 *
 * Below lg it does not fit next to the Add company button: only screen readers get
 * it here, and `TitleCheckProgress` shows it after the page title.
 */
export function CheckProgress() {
  return (
    // The live region always exists and only its text appears: a screen reader
    // announces a change only in a region that was already on the page.
    <div role="status" className="sr-only text-sm text-muted lg:not-sr-only">
      <ProgressText />
    </div>
  );
}

/**
 * The same indicator after a page title, below lg. Hidden from screen readers: the
 * header announces it on every width.
 */
export function TitleCheckProgress() {
  return (
    <div aria-hidden="true" className="text-sm text-muted lg:hidden">
      <ProgressText />
    </div>
  );
}
