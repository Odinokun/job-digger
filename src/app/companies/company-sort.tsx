"use client";

import { ListBox, Select } from "@heroui/react";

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
 * companies-sorting). The minimum width fits the longest label, so the row does not
 * move when the order changes. The height is that of a small button, as in
 * `company-filters.tsx`.
 */
export function CompanySort({ current, onChange, labels }: CompanySortProps) {
  return (
    <Select
      value={current}
      onChange={(key) => onChange(parseCompaniesSort(key))}
      aria-label={labels.group}
      className="min-w-44 flex-1 md:w-48 md:flex-none"
    >
      <Select.Trigger className="h-9 min-h-0 items-center py-0 md:h-8">
        <Select.Value className="truncate text-sm">
          {labels[current]}
        </Select.Value>
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover placement="bottom start" className="border">
        <ListBox>
          {COMPANIES_SORTS.map((sort) => (
            <ListBox.Item key={sort} id={sort} textValue={labels[sort]}>
              {labels[sort]}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
