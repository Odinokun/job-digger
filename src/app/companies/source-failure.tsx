"use client";

import { useTranslations } from "next-intl";

import { failureReasonKey } from "@/lib/checks/failed-sources";
import type { CompanySource } from "@/lib/companies/company-list";

import { LastChecked } from "./last-checked";

/**
 * Why a tracked source's last check failed, in red, and when it last worked
 * (task source-error-visible): "Page not found · Last ok: 21 hours ago". The
 * company card and the Edit modal show the same line, so the broken address is
 * visible in both. Nothing for a source whose last check did not fail.
 *
 * Vacancies are not deleted after a failure, and without the date of the last
 * success dead sources would look alive.
 */
export function SourceFailure({ source }: { source: CompanySource }) {
  const t = useTranslations("CompaniesPage");
  const reasons = useTranslations("FailedSources.reasons");

  if (!source.isTracked || source.lastCheck !== "failed") {
    return null;
  }

  // A failure from before the reason was stored has no reason yet: the next
  // check writes one.
  const reason =
    source.lastError === null
      ? t("checkFailed")
      : reasons(failureReasonKey(source.lastError.reason), {
          status: source.lastError.httpStatus ?? 0,
        });

  // Only the reason is red (UI rules, 5): the time of the last success is
  // metadata, muted like "Last ok", or two red texts would read as two errors.
  return (
    <>
      <span className="text-sm text-danger">{reason}</span>
      {source.lastSuccessAt === null ? (
        <span className="text-hint text-muted">{t("neverOk")}</span>
      ) : (
        <LastChecked at={source.lastSuccessAt} message="lastOk" />
      )}
    </>
  );
}
