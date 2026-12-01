"use client";

import { Magnifier, Xmark } from "@gravity-ui/icons";
import { SearchField } from "@heroui/react";
import { useEffect, useState } from "react";

import { IconButton } from "@/app/components/icon-button";

/** How long to wait after the last letter before re-reading the list. */
const TYPING_PAUSE_MS = 300;

interface CompanySearchProps {
  /** The search from the page URL - what the list shows now. */
  query: string;
  /** Puts the search into the page URL; has to be stable between renders. */
  onSearch: (query: string) => void;
  labels: { open: string; field: string; placeholder: string; close: string };
}

/**
 * Company search by name (task companies-search), one for all tabs: the magnifier
 * opens the field, and the list filters while the user types.
 *
 * The server searches, not the shown list: there are hundreds of companies, and
 * only the first 50 are loaded. The search lives in the URL (`?q=...`), like the
 * tab, so it survives a reload. The list is re-read after a pause in typing, not on
 * every letter.
 */
export function CompanySearch({ query, onSearch, labels }: CompanySearchProps) {
  const [isOpen, setIsOpen] = useState(query !== "");
  // Focus only for a field the user has just opened: on another tab or after a reload
  // an open field must not take it.
  const [wasOpenedHere, setWasOpenedHere] = useState(false);
  const [value, setValue] = useState(query);

  useEffect(() => {
    if (value.trim() === query.trim()) {
      return;
    }

    const timer = setTimeout(() => onSearch(value), TYPING_PAUSE_MS);

    return () => clearTimeout(timer);
  }, [value, query, onSearch]);

  function close() {
    setValue("");
    setIsOpen(false);
  }

  if (!isOpen) {
    return (
      <IconButton
        size="sm"
        variant="tertiary"
        label={labels.open}
        onPress={() => {
          setWasOpenedHere(true);
          setIsOpen(true);
        }}
      >
        <Magnifier />
      </IconButton>
    );
  }

  return (
    // The field spans the row next to the cross and the order buttons; on a phone
    // there is no room for both, and the buttons wrap to the next line.
    <div className="flex min-w-60 flex-1 items-center gap-2">
      {/* The label is for screen readers only: the magnifier in the field
          already says it is a search. The placeholder is an example name with
          "e.g.", as rule 4 asks. The group is 32 px tall, like the magnifier
          button: otherwise the field is 4 px taller than the button, and the
          list under it would jump as soon as search opened. */}
      <SearchField
        aria-label={labels.field}
        value={value}
        onChange={setValue}
        autoFocus={wasOpenedHere}
        className="min-w-0 flex-1"
      >
        <SearchField.Group className="h-8">
          <SearchField.SearchIcon />
          <SearchField.Input
            placeholder={labels.placeholder}
            className="h-full"
          />
        </SearchField.Group>
      </SearchField>
      <IconButton
        size="sm"
        variant="tertiary"
        label={labels.close}
        onPress={close}
      >
        <Xmark />
      </IconButton>
    </div>
  );
}
