"use client";

import { ListBox, Select } from "@heroui/react";

import {
  COMPANIES_FILTERS,
  parseCompaniesFilters,
  type CompaniesFilter,
} from "@/lib/companies/company-list";

interface CompanyFiltersProps {
  /** The filters shown as chosen. */
  chosen: CompaniesFilter[];
  onChange: (filters: CompaniesFilter[]) => void;
  labels: { group: string; button: string } & Record<CompaniesFilter, string>;
}

/**
 * Filters of the company list (task companies-filters), any number at once. The
 * trigger shows how many are on, not which: the names do not fit next to the order on
 * a phone, and the width must not change with the choice. The height is that of a
 * small button: 36 px on a phone, 32 px from `md`.
 */
export function CompanyFilters({
  chosen,
  onChange,
  labels,
}: CompanyFiltersProps) {
  return (
    <Select
      selectionMode="multiple"
      value={chosen}
      onChange={(keys) => onChange(parseCompaniesFilters(keys))}
      aria-label={labels.group}
      className="min-w-32 flex-1 md:w-36 md:flex-none"
    >
      <Select.Trigger className="h-9 min-h-0 items-center py-0 md:h-8">
        <Select.Value className="truncate text-sm">
          {chosen.length > 0
            ? `${labels.button} (${chosen.length})`
            : labels.button}
        </Select.Value>
        <Select.Indicator />
      </Select.Trigger>
      {/* The border: in the dark theme the list has the fill of the cards under it. */}
      <Select.Popover placement="bottom start" className="border">
        <ListBox selectionMode="multiple">
          {COMPANIES_FILTERS.map((filter) => (
            <ListBox.Item key={filter} id={filter} textValue={labels[filter]}>
              {labels[filter]}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
