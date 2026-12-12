"use client";

import { Chip } from "@heroui/react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { knownAtsName } from "@/lib/companies/known-ats";
import type { CareerPlatform } from "@/lib/companies/platform";
import type { Finding } from "@/server/discovery/discover";

import type { FoundPage } from "./form-state";

interface FoundPagesProps {
  findings: FoundPage[];
  /**
   * What stands on the right of a finding: in the Add modal "Add" or "In the
   * list", in Find pages on a Not tracked card a checkbox. Whether a finding
   * can be taken at all is `canAddFinding` (`lib/companies/findings.ts`).
   */
  action: (finding: FoundPage) => ReactNode;
  platformLabels: Record<CareerPlatform, string>;
}

/**
 * The list of Find pages findings (src/server/discovery/README.md): the
 * platform, the address and the result of the trial read, with the caller's
 * action on the right.
 */
export function FoundPages({
  findings,
  action,
  platformLabels,
}: FoundPagesProps) {
  const t = useTranslations("CompaniesPage.addCompany.found");

  if (findings.length === 0) {
    return <p className="text-sm text-muted">{t("nothing")}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <p id="found-pages-title" className="text-sm font-semibold">
        {t("title")}
      </p>
      <ul aria-labelledby="found-pages-title" className="flex flex-col gap-3">
        {findings.map((finding) => (
          <li key={finding.url} className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col text-sm">
              <span className="flex flex-wrap items-center gap-2">
                {/* An own page is not a platform, so it has its own caption:
                    "Own page - not supported yet".
                    A known ATS without a parser shows its name (task 5.15). */}
                <span className="font-medium">
                  {finding.platform === "unsupported"
                    ? (knownAtsName(finding.url) ?? t("ownPage"))
                    : platformLabels[finding.platform]}
                </span>
                <span className="text-muted">
                  {finding.trial.kind === "read"
                    ? finding.trial.more
                      ? t("vacanciesMore", {
                          count: finding.trial.vacancies,
                        })
                      : t("vacancies", { count: finding.trial.vacancies })
                    : finding.trial.kind === "unsupported"
                      ? t("notSupported")
                      : t("readFailed")}
                </span>
                <OwnershipMark finding={finding} />
                {finding.trackedIn === null ? null : (
                  <Chip size="sm" color="warning" variant="primary">
                    {t("alreadyTracked", { name: finding.trackedIn.name })}
                  </Chip>
                )}
              </span>
              {/* The address opens in a new tab, so the finding can be
                  checked before adding it (task 6.15). */}
              <a
                href={finding.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono break-all text-muted underline underline-offset-2"
              >
                {finding.url}
              </a>
            </div>

            <div className="shrink-0">{action(finding)}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The ownership note of a finding by name (task 5.05). A finding from the site
 * has no note: the link from the site is the proof.
 *
 * - the board leads to the company site - just a quiet caption, the finding is
 *   reliable;
 * - the board names another site as its own - a warning naming it: a company
 *   may have several domains, so a person decides;
 * - nothing is known - "check".
 */
function OwnershipMark({ finding }: { finding: Finding }) {
  const t = useTranslations("CompaniesPage.addCompany.found");
  const ownership = finding.ownership;

  if (finding.via === "site" || ownership === null) {
    return null;
  }

  if (ownership.kind === "confirmed") {
    return <span className="text-sm text-muted">{t("byNameConfirmed")}</span>;
  }

  return (
    <Chip size="sm" color="warning" variant="primary">
      {ownership.kind === "other"
        ? t("byNameOther", { site: ownership.site })
        : t("byName")}
    </Chip>
  );
}
