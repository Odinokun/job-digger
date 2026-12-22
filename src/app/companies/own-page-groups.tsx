"use client";

import { Description, Radio, RadioGroup, Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { OwnPagePreview } from "@/server/companies/own-page";

interface OwnPageGroupsProps {
  isLoading: boolean;
  /**
   * What the page showed, `null` until it is read. The caller handles a source
   * that is gone, so a refusal here means the page could not be loaded.
   */
  preview: OwnPagePreview | null;
  /** The address prefix of the chosen group. */
  value: string | null;
  onChange: (prefix: string) => void;
}

/** How many names of a group are shown: the rest is "and N more". */
const TITLES_SHOWN = 4;

/**
 * Up to three groups of repeating links on a company's own page, one of which is
 * its vacancies (task 6.21). Read as list on the card and Change list in Edit
 * offer the same choice.
 *
 * It shows exactly what the site's server returned: a filter after `#` or in
 * JavaScript is ignored by the server, and the names make that obvious at once.
 */
export function OwnPageGroups({
  isLoading,
  preview,
  value,
  onChange,
}: OwnPageGroupsProps) {
  const t = useTranslations("CompaniesPage.ownPage");

  if (isLoading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted">
        <Spinner color="current" size="sm" />
        {t("loading")}
      </p>
    );
  }

  if (preview === null) {
    return null;
  }

  if (!preview.ok) {
    return (
      <p role="alert" className="text-sm text-danger">
        {t("unavailable")}
      </p>
    );
  }

  const { groups } = preview;

  if (groups.length === 0) {
    return <p className="text-sm text-muted">{t("nothing")}</p>;
  }

  // The list a page is read by may be gone after the site was redone. A value no
  // radio has takes every radio out of the Tab order (`useRadio` in React Aria),
  // so it counts as no choice.
  const chosen = groups.some((group) => group.prefix === value) ? value : null;

  return (
    <RadioGroup aria-label={t("choose")} value={chosen} onChange={onChange}>
      <p className="text-sm text-muted">{t("choose")}</p>
      {groups.map((group) => (
        <Radio key={group.prefix} value={group.prefix}>
          <Radio.Content>
            <Radio.Control>
              <Radio.Indicator />
            </Radio.Control>
            {t("links", { count: group.vacancies.length })}
          </Radio.Content>
          <Description>
            {/* Names are text from another site, shown only as text. */}
            {group.vacancies
              .slice(0, TITLES_SHOWN)
              .map((vacancy) => vacancy.title)
              .join(" · ")}
            {group.vacancies.length > TITLES_SHOWN
              ? ` ${t("more", { count: group.vacancies.length - TITLES_SHOWN })}`
              : null}
          </Description>
        </Radio>
      ))}
    </RadioGroup>
  );
}
