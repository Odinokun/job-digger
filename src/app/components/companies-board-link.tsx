"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type {
  CompaniesTab,
  CompanyListItem,
} from "@/lib/companies/company-list";

/** What the Companies page does with a company added from the header. */
interface CompaniesBoardHandlers {
  onAdded: (added: CompanyListItem | null, firstCheck: string | null) => void;
  onSourceAdded: (companyId: string, saved: CompanyListItem | null) => void;
}

interface CompaniesBoardLink {
  /** The tab of the open Companies page; `null` on every other page. */
  tab: CompaniesTab | null;
  /** The handlers of the open Companies page; `null` on every other page. */
  getHandlers: () => CompaniesBoardHandlers | null;
  /** The Companies page registers itself and gets back the way to unregister. */
  register: (tab: CompaniesTab, handlers: CompaniesBoardHandlers) => () => void;
}

const CompaniesBoardLinkContext = createContext<CompaniesBoardLink>({
  tab: null,
  getHandlers: () => null,
  register: () => () => {},
});

/**
 * Lets the header's Add company button hand the new company to the Companies page.
 *
 * The rows on that page live in its state, so a company added from the header would
 * not appear there until a reload. The open page registers the same handlers its own
 * Add button uses, so both buttons behave alike: the row goes into the list at once,
 * and its card runs the first check.
 *
 * A re-read from the server instead of the row would show the company only after the
 * first check: Next runs Server Actions one at a time.
 */
export function CompaniesBoardLinkProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [tab, setTab] = useState<CompaniesTab | null>(null);
  // A ref, not state: the handlers change with every search and translation, and the
  // header does not have to re-render for that.
  const handlers = useRef<CompaniesBoardHandlers | null>(null);

  const getHandlers = useCallback(() => handlers.current, []);
  const register = useCallback(
    (boardTab: CompaniesTab, boardHandlers: CompaniesBoardHandlers) => {
      handlers.current = boardHandlers;
      setTab(boardTab);

      return () => {
        handlers.current = null;
        setTab(null);
      };
    },
    [],
  );

  const value = useMemo(
    () => ({ tab, getHandlers, register }),
    [tab, getHandlers, register],
  );

  return (
    <CompaniesBoardLinkContext.Provider value={value}>
      {children}
    </CompaniesBoardLinkContext.Provider>
  );
}

export function useCompaniesBoardLink(): CompaniesBoardLink {
  return useContext(CompaniesBoardLinkContext);
}
