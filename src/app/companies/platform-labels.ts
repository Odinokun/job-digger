import type { getTranslations } from "next-intl/server";

import type { CompanySource } from "@/lib/companies/company-list";

type CompaniesTranslator = Awaited<
  ReturnType<typeof getTranslations<"CompaniesPage">>
>;

/**
 * The platform names for the company cards and the Add company modal.
 *
 * Written out explicitly, not built in a loop: then a new platform in the
 * schema breaks the types here at once instead of quietly showing an empty label.
 * The Add company button in the header needs the same names, so the list lives
 * here, not in the Companies page.
 */
export function getPlatformLabels(
  t: CompaniesTranslator,
): Record<CompanySource["platform"], string> {
  return {
    greenhouse: t("platforms.greenhouse"),
    lever: t("platforms.lever"),
    ashby: t("platforms.ashby"),
    workday: t("platforms.workday"),
    peopleforce: t("platforms.peopleforce"),
    breezy: t("platforms.breezy"),
    cleverstaff: t("platforms.cleverstaff"),
    hurma: t("platforms.hurma"),
    personio: t("platforms.personio"),
    softgarden: t("platforms.softgarden"),
    workable: t("platforms.workable"),
    bamboohr: t("platforms.bamboohr"),
    pinpoint: t("platforms.pinpoint"),
    talentadore: t("platforms.talentadore"),
    smartrecruiters: t("platforms.smartrecruiters"),
    schema_org: t("platforms.schemaOrg"),
    own_page: t("platforms.ownPage"),
    unsupported: t("platforms.unsupported"),
  };
}
