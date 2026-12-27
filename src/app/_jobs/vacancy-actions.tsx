"use client";

import {
  Check,
  Comment,
  CommentFill,
  Envelope,
  Star,
  StarFill,
} from "@gravity-ui/icons";
import { cn } from "@heroui/react";
import { useTranslations } from "next-intl";

import { IconButton } from "@/app/components/icon-button";

import type {
  VacancyListItem,
  VacancyPatch,
} from "@/lib/vacancies/vacancy-list";

interface VacancyActionsProps {
  vacancy: VacancyListItem;
  /** An action on the row: the page applies it - at once and optimistically. */
  onMark: (patch: VacancyPatch) => void;
  /** Whether to offer the Applied toggle - only on the Favorites tab. */
  showsApplied: boolean;
}

/**
 * The Jobs row actions: the Favorite, Applied and Read toggles, in that order.
 *
 * Icon-only buttons are `IconButton`, with a tooltip on hover. The label says
 * what will happen, not the current state: "Mark as read" on an unread one.
 * [`jobs-board.tsx`](./jobs-board.tsx) holds the state and the server request:
 * the action shows at once and rolls back on failure, so the button has no
 * waiting state of its own.
 *
 * Opening the original is the link in the title itself, and it does not change Read.
 */
export function VacancyActions({
  vacancy,
  onMark,
  showsApplied,
}: VacancyActionsProps) {
  const t = useTranslations("JobsPage");

  return (
    // 16px apart, so that a finger going for one button does not hit its neighbour.
    // Three buttons on a screen under 384px are 8px apart: with 16 the Ukrainian
    // date beside them does not fit on one line.
    <div
      className={cn(
        "flex items-center gap-4",
        showsApplied && "max-[24rem]:gap-2",
      )}
    >
      <IconButton
        size="sm"
        variant="tertiary"
        // No `aria-pressed`: the label already changes with the state, and a
        // screen reader would hear the state twice. A sighted user sees it from
        // the filled star.
        label={vacancy.isFavorite ? t("unfavorite") : t("favorite")}
        onPress={() =>
          onMark({
            id: vacancy.id,
            changes: { isFavorite: !vacancy.isFavorite },
          })
        }
      >
        {/* A favorite is in the attention colour (src/app/README.md#ink-theme). */}
        {vacancy.isFavorite ? (
          <StarFill className="text-attention" />
        ) : (
          <Star />
        )}
      </IconButton>
      {showsApplied ? (
        <IconButton
          size="sm"
          variant="tertiary"
          label={vacancy.isApplied ? t("unmarkApplied") : t("markAsApplied")}
          onPress={() =>
            onMark({
              id: vacancy.id,
              changes: { isApplied: !vacancy.isApplied },
            })
          }
        >
          {/* Filled in the attention colour, like the star (the author's decision). */}
          {vacancy.isApplied ? (
            <CommentFill className="text-attention" />
          ) : (
            <Comment />
          )}
        </IconButton>
      ) : null}
      {/* Read is the last button, at the right edge: going down a long list,
          the thumb taps the same spot on every row. */}
      <IconButton
        size="sm"
        variant="tertiary"
        label={vacancy.isRead ? t("markAsUnread") : t("markAsRead")}
        onPress={() =>
          onMark({ id: vacancy.id, changes: { isRead: !vacancy.isRead } })
        }
      >
        {vacancy.isRead ? <Envelope /> : <Check />}
      </IconButton>
    </div>
  );
}
