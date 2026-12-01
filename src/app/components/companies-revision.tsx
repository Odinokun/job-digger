"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface CompaniesRevisionValue {
  /** Goes up by one on every change made outside the Companies page. */
  revision: number;
  /** Tells the Companies page that its rows may be out of date. */
  bump: () => void;
}

const CompaniesRevisionContext = createContext<CompaniesRevisionValue>({
  revision: 0,
  bump: () => {},
});

/**
 * Lets the header tell the Companies page that a company was added or changed.
 *
 * The rows on the Companies page live in its state, so a new company from the
 * header would not appear there until a reload. The board compares `revision`
 * with the value it last saw and re-reads its rows when it differs
 * (`companies-board.tsx`). The provider wraps the header and the page, so both
 * reach it.
 */
export function CompaniesRevisionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [revision, setRevision] = useState(0);
  const bump = useCallback(() => setRevision((current) => current + 1), []);
  const value = useMemo(() => ({ revision, bump }), [revision, bump]);

  return (
    <CompaniesRevisionContext.Provider value={value}>
      {children}
    </CompaniesRevisionContext.Provider>
  );
}

export function useCompaniesRevision(): CompaniesRevisionValue {
  return useContext(CompaniesRevisionContext);
}
