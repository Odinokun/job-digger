"use client";

import { Chip, cn } from "@heroui/react";
import { useFormatter, useTranslations } from "next-intl";

import type {
  VacancyListItem,
  VacancyPatch,
} from "@/lib/vacancies/vacancy-list";

import { VacancyActions } from "./vacancy-actions";

/**
 * One row of the Jobs list: the title as a link to the original, the company,
 * the location, the discovery date and the row actions. An unread
 * vacancy has a bolder title and a dot in the attention colour before it - on
 * the All and Favorites tabs that is what sets it apart from a read one.
 *
 * On Favorites an applied vacancy is muted: it needs no more action, but stays in its
 * place. Muted text, not `opacity`: opacity would also fade the buttons and bring the
 * contrast below 4.5:1 (task vacancy-applied-button).
 *
 * The title, company and location come from other sites, so they render only as
 * text - JSX escapes them itself. The link opens in a new tab with
 * `rel="noopener noreferrer"` (CLAUDE.md, "Security").
 */
interface VacancyRowProps {
  vacancy: VacancyListItem;
  onMark: (patch: VacancyPatch) => void;
  /** Whether the Applied mark is shown and offered - only on the Favorites tab. */
  showsApplied: boolean;
}

export function VacancyRow({ vacancy, onMark, showsApplied }: VacancyRowProps) {
  const t = useTranslations("JobsPage");
  const format = useFormatter();
  const isMuted = showsApplied && vacancy.isApplied;

  // From `sm` (640px) the date and the actions are always on the right: a long
  // title wraps inside the left block (`min-w-0`) instead of pushing them to a
  // new line. Aligned to the top: with a two-line title the actions face its
  // start. Narrower, the row is a column and the date and the actions come
  // first (`order-first`), above the title: the buttons are at the same height
  // from the top of every row, whatever the title's length. On Unread a row
  // marked as read leaves the list, and the next one's Read button lands right
  // under the finger. Under the title they moved with its line count (task
  // vacancy-row-mobile put them there; the layout was picked from sketches).
  //
  // The row under the mouse lightens a little - the `bg-surface` card background
  // with a smooth transition (task 6.19). To keep the text in line with the page
  // heading, the background extends into the page margin: `-mx-4 px-4`. The
  // margin is at least 16px, and `hover:` in Tailwind v4 applies only where there
  // is a mouse.
  return (
    <div className="-mx-4 flex flex-col gap-x-6 gap-y-1 rounded-lg px-4 py-3 transition-colors hover:bg-surface sm:flex-row sm:items-start sm:justify-between">
      {/* The "new" dot sits in its own narrow column before the title, inside
          the text column, not in the page margin (UI audit, B3): there it almost
          touched the edge of a phone screen. For a read vacancy the column is
          empty, so all titles line up. Its centre is at the middle of the
          title's first line (line height 24px). On a phone the dot moves to the
          line with the date, and this column only keeps the indent. */}
      <div className="flex min-w-0 gap-2">
        <span aria-hidden className="flex h-6 w-2 shrink-0 items-center">
          {vacancy.isRead ? null : (
            <span className="hidden size-2 rounded-full bg-attention sm:block" />
          )}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={vacancy.url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "underline-offset-2 hover:underline",
                !vacancy.isRead && "font-semibold",
                isMuted && "text-muted",
              )}
            >
              {vacancy.title}
            </a>
            {vacancy.closedAt === null ? null : (
              <Chip size="sm" color="warning" variant="primary">
                {t("closed")}
              </Chip>
            )}
          </div>
          {/* "Company · city": the company in the main colour, the city muted,
            a separator between them (audit, B3) - before, both had the same
            colour and read as one phrase. */}
          <div className="flex flex-wrap gap-x-2 text-hint text-muted">
            <span className={cn("font-medium", !isMuted && "text-foreground")}>
              {vacancy.companyName}
            </span>
            <span aria-hidden>·</span>
            {/* The dash is not translated: it is not a word but a "no data" sign. */}
            <span>{vacancy.location ?? "—"}</span>
          </div>
        </div>
      </div>
      {/* An absolute date in the user's locale: the relative format stays for
          "Last checked". The time zone is the one next-intl passes from the
          server, so server and client text match. */}
      <div className="order-first flex shrink-0 items-center gap-2 sm:order-0 sm:gap-4">
        {/* The phone's "new" dot, in the same 8px column as the one above, so the
            date lines up with the title under it. */}
        <span aria-hidden className="flex w-2 shrink-0 sm:hidden">
          {vacancy.isRead ? null : (
            <span className="size-2 rounded-full bg-attention" />
          )}
        </span>
        <time
          dateTime={vacancy.firstDetectedAt.toISOString()}
          className="mr-auto text-hint text-muted tabular-nums sm:mr-0"
        >
          {format.dateTime(vacancy.firstDetectedAt, { dateStyle: "medium" })}
        </time>
        <VacancyActions
          vacancy={vacancy}
          onMark={onMark}
          showsApplied={showsApplied}
        />
      </div>
    </div>
  );
}
