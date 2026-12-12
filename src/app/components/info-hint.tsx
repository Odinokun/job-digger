"use client";

import { CircleInfo } from "@gravity-ui/icons";
import { Popover } from "@heroui/react";

import { IconButton } from "./icon-button";

interface InfoHintProps {
  /** The button's name: its `aria-label` and the tooltip on hover. */
  label: string;
  /** The explanation itself. */
  children: string;
}

/**
 * An ⓘ button next to a field label that opens its explanation (task
 * career-pages-multi-add): a long hint no longer stands under the field, where
 * only the error text is left.
 *
 * A popover opened by a press, not a tooltip alone: a tooltip appears on hover
 * and keyboard focus only, so on a phone the text would be out of reach. The
 * tooltip stays as on every icon-only button and names what the button opens.
 */
export function InfoHint({ label, children }: InfoHintProps) {
  return (
    <Popover>
      <IconButton
        size="sm"
        variant="ghost"
        label={label}
        type="button"
        className="size-6 min-w-6 text-muted"
      >
        <CircleInfo />
      </IconButton>
      <Popover.Content placement="top" className="max-w-xs">
        <Popover.Dialog>
          <p className="text-sm">{children}</p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
