import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";

import {
  COMPANIES_SORT_COOKIE_NAME,
  parseCompaniesFilters,
  parseCompaniesSort,
  parseCompaniesTab,
  type DiscoveryStatus,
} from "@/lib/companies/company-list";
import { countCompaniesByTab, listCompanies } from "@/server/companies/list";
import { getDb } from "@/server/db/client";
import { getSystemUser } from "@/server/db/system-user";

import { CompaniesBoard } from "./companies-board";
import { CompaniesTabs } from "./companies-tabs";
import { getPlatformLabels } from "./platform-labels";

const TAB_LABELS = {
  tracked: "tracked",
  "not-tracked": "notTracked",
  attention: "attention",
  all: "all",
} as const;

const EMPTY_LABELS = {
  tracked: "emptyTracked",
  "not-tracked": "emptyNotTracked",
  attention: "emptyAttention",
  all: "emptyAll",
} as const;

export default async function CompaniesPage({
  searchParams,
}: PageProps<"/companies">) {
  const t = await getTranslations("CompaniesPage");
  const params = await searchParams;
  const tab = parseCompaniesTab(params.tab);
  const query = typeof params.q === "string" ? params.q : "";
  const filters = parseCompaniesFilters(params.filter);
  const isSearching = query.trim() !== "";
  const isNarrowed = isSearching || filters.length > 0;

  const sort = parseCompaniesSort(
    (await cookies()).get(COMPANIES_SORT_COOKIE_NAME)?.value,
  );

  const db = getDb();
  const user = await getSystemUser(db);
  const totals = countCompaniesByTab(db, user.id);
  const [{ items: companies, nextCursor }, total, found] = await Promise.all([
    listCompanies(db, { userId: user.id, tab, query, filters, sort }),
    totals,
    isNarrowed ? countCompaniesByTab(db, user.id, { query, filters }) : totals,
  ]);

  const platformLabels = getPlatformLabels(t);

  const statusLabels: Record<DiscoveryStatus, string> = {
    not_checked: t("statuses.notChecked"),
    not_found: t("statuses.notFound"),
    unsupported: t("statuses.unsupported"),
    check_failed: t("statuses.checkFailed"),
    possible_page: t("statuses.possiblePage"),
  };

  return (
    <CompaniesBoard
      // The key is the tab: the shown rows of one tab must not leak into another.
      key={tab}
      tab={tab}
      title={t("title")}
      tabs={
        <CompaniesTabs
          view={{ tab, query, filters }}
          label={t("tabsLabel")}
          counts={found}
          hasAttention={total.attention > 0}
          labels={{
            tracked: t("tracked"),
            notTracked: t("notTracked"),
            attention: t("attention"),
            all: t("all"),
          }}
        />
      }
      initialItems={companies}
      initialCursor={nextCursor}
      // An empty result of a search or filters says so instead of "no companies yet":
      // both stay on when the tab changes and are easy to forget.
      emptyLabel={
        isSearching
          ? t(filters.length > 0 ? "emptySearchAndFilters" : "emptySearch", {
              query: query.trim(),
            })
          : t(filters.length > 0 ? "emptyFilters" : EMPTY_LABELS[tab])
      }
      listHeading={t(TAB_LABELS[tab])}
      loadMoreLabel={t("loadMore")}
      noSourcesLabel={t("noSources")}
      platformLabels={platformLabels}
      statusLabels={statusLabels}
      hasTracked={total.tracked > 0}
      hasNotTracked={total.notTracked > 0}
      hasCompanies={total.all > 0}
      sort={sort}
      sortLabels={{
        group: t("sort.label"),
        name: t("sort.name"),
        recent: t("sort.recent"),
      }}
      query={query}
      filters={filters}
      filterLabels={{
        group: t("filters.label"),
        button: t("filters.button"),
        "link-only": t("filters.linkOnly"),
        errors: t("filters.errors"),
        unsupported: t("filters.unsupported"),
      }}
      searchLabels={{
        open: t("search"),
        field: t("searchLabel"),
        placeholder: t("searchPlaceholder"),
        close: t("closeSearch"),
      }}
    />
  );
}
