import Link from "next/link";

import {
  companiesHref,
  type CompaniesView,
} from "@/lib/companies/company-list";

interface CompaniesTabsProps {
  /** What is shown now: a tab link changes the tab and keeps the search and the filters. */
  view: CompaniesView;
  label: string;
  /** What the tabs show: with a search or filters, only the companies found. */
  counts: Record<CountKey, number>;
  /** Whether any company needs attention, found or not. */
  hasAttention: boolean;
  labels: Record<CountKey, string>;
}

type CountKey = "tracked" | "notTracked" | "attention" | "all";

const TAB_LINKS = [
  { tab: "tracked", key: "tracked" },
  { tab: "not-tracked", key: "notTracked" },
  { tab: "attention", key: "attention" },
  { tab: "all", key: "all" },
] as const;

/**
 * The Tracked / Not tracked / Needs attention / All tabs.
 *
 * This is navigation between URLs, not a switch inside the page: the state lives
 * in the URL, so a tab can be reloaded and sent as a link, and the list stays a
 * server list. Hence `nav` + `aria-current`, not `role="tablist"` from HeroUI
 * Tabs - which would also make the page a client page.
 *
 * Needs attention (task 6.11) shows only when such companies exist or the tab is
 * open: normally it is not there at all. A search or filters do not hide it, so the
 * tabs do not move while the list narrows. All lists every company and comes last, as
 * on Jobs.
 */
export function CompaniesTabs({
  view,
  label,
  counts,
  hasAttention,
  labels,
}: CompaniesTabsProps) {
  return (
    // On a narrow screen the tabs do not wrap but scroll in their own strip (UI
    // audit, A1). The line under them is an inset shadow, not a border: the
    // scrolling container would clip an underline lying on a border.
    <nav
      aria-label={label}
      className="flex [scrollbar-width:none] gap-4 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)] sm:gap-6"
    >
      {TAB_LINKS.map(({ tab, key }) => {
        const isActive = tab === view.tab;

        if (tab === "attention" && !hasAttention && !isActive) {
          return null;
        }

        return (
          <Link
            key={tab}
            href={companiesHref({ ...view, tab })}
            aria-current={isActive ? "page" : undefined}
            className={
              isActive
                ? "shrink-0 border-b-2 border-foreground py-2 text-sm font-medium whitespace-nowrap"
                : "shrink-0 border-b-2 border-transparent py-2 text-sm whitespace-nowrap text-muted hover:text-foreground"
            }
          >
            {labels[key]}
            {/* The space is text, not padding: otherwise a screen reader runs
                the name and the number together ("Unread(12)"). Digits of
                equal width, as on the Jobs tabs. */}{" "}
            <span className="text-muted tabular-nums">({counts[key]})</span>
          </Link>
        );
      })}
    </nav>
  );
}
