"use client";

import { useTranslations } from "next-intl";

import type { CompanySource } from "@/lib/companies/company-list";

/**
 * "· 10 vacancies" after the platform name (task source-vacancy-count, variant A
 * of the mockup). The number is the source's open vacancies, read duplicates of
 * other sources included, so a page that always shows 0 stands out: a zero is in
 * the attention colour, like a page we do not read.
 *
 * Only after a successful check: before the first one a zero would mislead, and
 * after a failure `SourceFailure` already explains the state. A page nothing
 * reads (Unsupported, Link only) is never tracked, so it shows nothing.
 */
export function SourceVacancyCount({ source }: { source: CompanySource }) {
  const t = useTranslations("CompaniesPage");

  if (!source.isTracked || source.lastCheck !== "ok") {
    return null;
  }

  return (
    <span
      className={
        source.openVacancies === 0
          ? "font-medium text-attention tabular-nums"
          : "text-muted tabular-nums"
      }
    >
      {t("sourceVacancies", { count: source.openVacancies })}
    </span>
  );
}
