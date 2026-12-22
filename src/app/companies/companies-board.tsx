"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import type { ReactNode } from "react";

import { TitleCheckProgress } from "@/app/components/check-progress";
import { useCheckStatus } from "@/app/components/check-status-provider";
import { useCompaniesBoardLink } from "@/app/components/companies-board-link";
import { useActionFailedToast } from "@/app/components/use-action-failed-toast";
import { isBusy } from "@/lib/checks/status-poller";
import {
  companiesHref,
  compareCompanyRows,
  compareRecentCompanyRows,
  matchesCompanyFilters,
  matchesCompanySearch,
  type CompaniesFilter,
  type CompaniesSort,
  type CompaniesTab,
  type CompanyListItem,
  type CompanySource,
  type DiscoveryStatus,
} from "@/lib/companies/company-list";
import type { Cursor } from "@/lib/pagination/cursor";

import {
  checkCompanyNowAction,
  loadMoreCompaniesAction,
  reloadCompaniesAction,
  setCompaniesSortAction,
} from "./actions";
import { AddCompanyDialog } from "./add-company-dialog";
import { CheckAllButton } from "./check-all-button";
import { FindNewPagesButton } from "./find-new-pages-button";
import { CompaniesList } from "./companies-list";
import { CompanyFilters } from "./company-filters";
import { CompanySearch } from "./company-search";
import { CompanySort } from "./company-sort";

interface CompaniesBoardProps {
  tab: CompaniesTab;
  title: string;
  /** The tabs with counters - a server component, so they arrive ready-made. */
  tabs: ReactNode;
  /** The first batch: the server renders it, so the list is visible without JavaScript. */
  initialItems: CompanyListItem[];
  initialCursor: Cursor | null;
  emptyLabel: string;
  /** The tab name - the hidden heading of the list, see `companies-list.tsx`. */
  listHeading: string;
  loadMoreLabel: string;
  noSourcesLabel: string;
  platformLabels: Record<CompanySource["platform"], string>;
  statusLabels: Record<DiscoveryStatus, string>;
  /** Whether Tracked has at least one company - otherwise Check all is disabled. */
  hasTracked: boolean;
  /** Whether Not tracked has at least one company - otherwise Find new pages is disabled. */
  hasNotTracked: boolean;
  /** Whether there is any company at all - otherwise there is nothing to narrow or sort. */
  hasCompanies: boolean;
  /** The order from the cookie - the one `initialItems` came in. */
  sort: CompaniesSort;
  sortLabels: { group: string } & Record<CompaniesSort, string>;
  /** The name search from the URL, one for all tabs; an empty string is no search. */
  query: string;
  /** The filters from the URL, one set for all tabs. */
  filters: CompaniesFilter[];
  filterLabels: { group: string; button: string } & Record<
    CompaniesFilter,
    string
  >;
  searchLabels: {
    open: string;
    field: string;
    placeholder: string;
    close: string;
  };
}

/**
 * The Companies page as a whole: the Add button, the tabs and the list.
 *
 * The shown rows live here, not in the list itself, because Add, Edit and Load
 * more all change them, side by side. If the state lived in the list, the Add
 * button on the page would have no way to reach it, and an added company would
 * appear only after a reload.
 *
 * A page refresh does not touch the list: it is built from its own state. So
 * every action returns the row it touched, and `revalidatePath` stays for the
 * tab counters, which are rendered on the server.
 *
 * State does not leak between tabs: the `key` on this component is the tab.
 */
export function CompaniesBoard({
  tab,
  title,
  tabs,
  initialItems,
  initialCursor,
  emptyLabel,
  listHeading,
  loadMoreLabel,
  noSourcesLabel,
  platformLabels,
  statusLabels,
  hasTracked,
  hasNotTracked,
  hasCompanies,
  sort,
  sortLabels,
  query,
  filters,
  filterLabels,
  searchLabels,
}: CompaniesBoardProps) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);

  // A new search, filter or order means a new list from the first batch. Not through
  // `key`, as with the tab: remounting would take focus off the search field
  // mid-typing, or off the button just pressed. The state is reset during render when
  // the prop changes
  // (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  const listKey = JSON.stringify([query, filters, sort]);
  // The filters come as a new array on every server render; this one changes only
  // with its value, so it is safe in dependencies.
  const [shown, setShown] = useState({ listKey, filters });
  if (listKey !== shown.listKey) {
    setShown({ listKey, filters });
    setItems(initialItems);
    setCursor(initialCursor);
  }
  const [isPending, startTransition] = useTransition();
  // The pressed button changes at once; the list follows with the server response.
  const [isSorting, startSorting] = useTransition();
  const [chosenSort, setChosenSort] = useOptimistic(sort);
  const shownFilters = shown.filters;
  // What is shown by the time a response arrives.
  const latest = useRef({ listKey, sort, query, filters });
  useEffect(() => {
    latest.current = { listKey, sort, query, filters: shownFilters };
  }, [listKey, sort, query, shownFilters]);

  // The search and the filters live in the URL together, and either may change while
  // the other is still on its way: the next address is built from the last one asked
  // for, not from the one shown.
  const router = useRouter();
  const [isNarrowing, startNarrowing] = useTransition();
  const [chosenFilters, setChosenFilters] = useOptimistic(filters);
  const asked = useRef({ query, filters });
  useEffect(() => {
    // Not while a newer address is on its way: that would drop its half of the change.
    if (!isNarrowing) asked.current = { query, filters: shownFilters };
  }, [isNarrowing, query, shownFilters]);

  /** `replace`, not `push`: every letter would end up in the browser history. */
  const narrow = useCallback(
    (change: { query?: string; filters?: CompaniesFilter[] }) => {
      const next = { ...asked.current, ...change };
      asked.current = next;

      startNarrowing(() => {
        setChosenFilters(next.filters);
        router.replace(companiesHref({ tab, ...next }), { scroll: false });
      });
    },
    [router, tab, setChosenFilters],
  );

  const search = useCallback(
    (text: string) => narrow({ query: text }),
    [narrow],
  );

  const chooseFilters = useCallback(
    (next: CompaniesFilter[]) => narrow({ filters: next }),
    [narrow],
  );

  // The company whose card should start the first check by itself: a new one (task
  // 5.09) or one whose own page got a list. The card clears it as the check starts.
  const [firstCheckId, setFirstCheckId] = useState<string | null>(null);
  const clearFirstCheck = useCallback(() => setFirstCheckId(null), []);
  const showActionFailed = useActionFailedToast();
  const { status } = useCheckStatus();
  const isCheckRunning = status !== null && isBusy(status);
  const wasCheckRunning = useRef(false);
  const shownCount = items.length;

  // A general check or Find new pages has ended - statuses, "Last checked" and
  // the contents of the tabs have changed, while the rows live in state and do
  // not update themselves. Re-read as many as are shown, so as not to lose the
  // loaded batches.
  useEffect(() => {
    if (wasCheckRunning.current && !isCheckRunning) {
      void reloadCompaniesAction(
        tab,
        shownCount,
        query,
        sort,
        shownFilters,
      ).then((result) => {
        // The search, a filter or the order changed meanwhile: the list has been
        // read again with the new one.
        if (!result.ok || latest.current.listKey !== listKey) return;
        setItems(result.items);
        setCursor(result.nextCursor);
      });
    }
    wasCheckRunning.current = isCheckRunning;
  }, [isCheckRunning, tab, shownCount, query, sort, shownFilters, listKey]);

  const chooseSort = useCallback(
    (next: CompaniesSort) => {
      startSorting(async () => {
        setChosenSort(next);
        await setCompaniesSortAction(next);
      });
    },
    [setChosenSort],
  );

  /**
   * Whether the list would show the row now. Through the ref, so that `applyRow`
   * stays the same function: the Edit dialog hands its result over in an effect that
   * depends on it, and a new function would put an old row back.
   */
  const matches = useCallback((row: CompanyListItem) => {
    const { query, filters } = latest.current;

    return (
      matchesCompanySearch(row.name, query) &&
      matchesCompanyFilters(row.sources, filters)
    );
  }, []);

  /**
   * The row an action touched replaces its previous version.
   *
   * Only the row, not the whole list: a re-read would drop the loaded batches,
   * and a user who scrolled to the two-hundredth company would be back at the
   * first fifty. `null` means the company does not belong to this tab - the row
   * is removed (or not added).
   *
   * The name or the date added sets the position, so what is shown is re-sorted in
   * the same order as the query. A company that comes after everything
   * loaded stays at the end of the list until the next read from the server puts
   * it in place. A row that does not match the search or the filters (a company
   * renamed in Edit, or one whose check has just passed under Has errors) is removed
   * too - the server would not have shown it either.
   */
  const applyRow = useCallback(
    (companyId: string, row: CompanyListItem | null) => {
      setItems((shown) => {
        const without = shown.filter((company) => company.id !== companyId);

        return row && matches(row)
          ? [...without, row].sort(
              latest.current.sort === "recent"
                ? compareRecentCompanyRows
                : compareCompanyRows,
            )
          : without;
      });
    },
    [matches],
  );

  /**
   * A deleted company is removed from the list: the same `applyRow` without a
   * row. A separate callback rather than `applyRow` directly, because the delete
   * dialog has nothing to return - the row is gone.
   */
  const removeRow = useCallback(
    (companyId: string) => {
      applyRow(companyId, null);
    },
    [applyRow],
  );

  /**
   * A new company: the row goes into the list, and the first check runs if there
   * is anything to check (src/app/README.md, "Adding a company").
   *
   * A visible card checks itself - with the Check now button and its spinner, as
   * after a click. If it is not visible (the company was added from the Not
   * tracked tab), the check runs without a button; the action's response updates
   * the Jobs counter.
   */
  const addRow = useCallback(
    (added: CompanyListItem | null, firstCheck: string | null) => {
      if (added) {
        applyRow(added.id, added);
      }

      if (firstCheck === null) {
        return;
      }

      // A card that is in the list starts the check by itself and shows the result, on
      // Needs attention too: a list of an own page that stopped working is changed
      // there, and the card would keep the old failure. Otherwise the check starts
      // from here.
      if (added !== null && matches(added)) {
        setFirstCheckId(firstCheck);
        return;
      }

      void checkCompanyNowAction(firstCheck, tab).then((result) => {
        if (!result.ok && result.reason !== "check-running") {
          showActionFailed();
        }
      });
    },
    [applyRow, tab, matches, showActionFailed],
  );

  // Add company in the header does the same as the button on this page. A layout
  // effect: `addRow` changes after every Server Action, and the header's effect that
  // hands over the Save result runs before this component's ordinary effects - it
  // would find the handlers already removed and not yet set again.
  const { register } = useCompaniesBoardLink();

  useLayoutEffect(
    () => register(tab, { onAdded: addRow, onSourceAdded: applyRow }),
    [register, tab, addRow, applyRow],
  );

  /**
   * Read as list or Change list in Edit saved a recipe: the company row is
   * replaced with a fresh one, and if the company left the tab (Needs attention,
   * Not tracked → Tracked), the card disappears. `addRow` does not fit here: it is
   * for a new company not yet in the list, and removes nothing on `null` - the card
   * stayed with the unread-page note until a reload. The first check runs as after
   * Add company.
   */
  const recipeApplied = useCallback(
    (company: CompanyListItem | null, companyId: string) => {
      applyRow(companyId, company);
      addRow(company, companyId);
    },
    [applyRow, addRow],
  );

  const loadMore = useCallback(() => {
    // While the list is changing, the cursor still belongs to the old one, and the
    // batch would be appended to the new list.
    if (!cursor || isSorting || isNarrowing) {
      return;
    }

    startTransition(async () => {
      const result = await loadMoreCompaniesAction(
        tab,
        cursor,
        query,
        sort,
        shownFilters,
      );

      if (!result.ok) {
        showActionFailed();
        return;
      }

      // The list has changed meanwhile, for example the typing has reached the URL.
      if (latest.current.listKey !== listKey) return;

      setItems((shown) => [...shown, ...result.items]);
      setCursor(result.nextCursor);
    });
  }, [
    cursor,
    isSorting,
    isNarrowing,
    tab,
    query,
    sort,
    shownFilters,
    listKey,
    showActionFailed,
  ]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            {title}
          </h1>
          <TitleCheckProgress />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Check all on Tracked and Needs attention: Not tracked never takes
              part in a general check, and on Needs attention the check shows
              whether a failing source has come back. */}
          {tab !== "not-tracked" ? (
            <CheckAllButton isDisabled={!hasTracked} />
          ) : (
            // On Not tracked, Find new pages takes the place of Check all.
            <FindNewPagesButton isDisabled={!hasNotTracked} />
          )}
          {/* The Add button lives on the Companies page, next to the list. */}
          <AddCompanyDialog
            tab={tab}
            onAdded={addRow}
            onSourceAdded={applyRow}
            platformLabels={platformLabels}
          />
        </div>
      </div>

      <div className="mt-4">{tabs}</div>

      {/* The same row on every tab, an empty one too, so that nothing jumps between
          tabs; without companies there is nothing to narrow or sort. */}
      {hasCompanies || items.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <CompanyFilters
            chosen={chosenFilters}
            onChange={chooseFilters}
            labels={filterLabels}
          />
          <CompanySort
            current={chosenSort}
            onChange={chooseSort}
            labels={sortLabels}
          />
          <CompanySearch
            query={query}
            onSearch={search}
            labels={searchLabels}
          />
        </div>
      ) : null}

      <CompaniesList
        tab={tab}
        items={items}
        hasMore={cursor !== null}
        isLoadingMore={isPending || isSorting || isNarrowing}
        onLoadMore={loadMore}
        onSaved={applyRow}
        onDeleted={removeRow}
        onRecipeApplied={recipeApplied}
        firstCheckId={firstCheckId}
        onFirstCheckStarted={clearFirstCheck}
        emptyLabel={emptyLabel}
        heading={listHeading}
        loadMoreLabel={loadMoreLabel}
        noSourcesLabel={noSourcesLabel}
        platformLabels={platformLabels}
        statusLabels={statusLabels}
      />
    </>
  );
}
