"use client";

import { ToggleButton, ToggleButtonGroup } from "@heroui/react";

import {
  COMPANIES_SORTS,
  parseCompaniesSort,
  type CompaniesSort,
} from "@/lib/companies/company-list";

interface CompanySortProps {
  /** The order shown as chosen. */
  current: CompaniesSort;
  onChange: (sort: CompaniesSort) => void;
  labels: { group: string } & Record<CompaniesSort, string>;
}

/**
 * The order of company cards: by name or the last added first (task
 * companies-sorting). `size="sm"` has the height of the search button next to it on
 * the All tab: 32 px, on a phone 36 px.
 */
export function CompanySort({ current, onChange, labels }: CompanySortProps) {
  return (
    <ToggleButtonGroup
      size="sm"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={new Set([current])}
      onSelectionChange={(keys) => {
        const [first] = [...keys];

        onChange(parseCompaniesSort(first));
      }}
      aria-label={labels.group}
    >
      {COMPANIES_SORTS.map((sort, index) => (
        <ToggleButton key={sort} id={sort}>
          {index > 0 ? <ToggleButtonGroup.Separator /> : null}
          {labels[sort]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
