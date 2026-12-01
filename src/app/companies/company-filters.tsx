"use client";

import { ToggleButton, ToggleButtonGroup } from "@heroui/react";

import {
  COMPANIES_FILTERS,
  parseCompaniesFilters,
  type CompaniesFilter,
} from "@/lib/companies/company-list";

interface CompanyFiltersProps {
  /** The filters shown as pressed. */
  chosen: CompaniesFilter[];
  onChange: (filters: CompaniesFilter[]) => void;
  labels: { group: string } & Record<CompaniesFilter, string>;
}

/**
 * Filters of the company list (task companies-filters), any number at once. Detached
 * buttons, unlike the order next to them: there only one is pressed. They wrap on a
 * phone, where the Ukrainian labels do not fit in one line.
 */
export function CompanyFilters({
  chosen,
  onChange,
  labels,
}: CompanyFiltersProps) {
  return (
    <ToggleButtonGroup
      size="sm"
      isDetached
      selectionMode="multiple"
      selectedKeys={new Set(chosen)}
      onSelectionChange={(keys) => onChange(parseCompaniesFilters([...keys]))}
      aria-label={labels.group}
      className="flex-wrap justify-start"
    >
      {COMPANIES_FILTERS.map((filter) => (
        <ToggleButton key={filter} id={filter}>
          {labels[filter]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
