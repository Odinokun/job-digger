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

  // One grid, placed differently by width; the DOM order (title first) is the
  // reading order for screen readers at both widths.
  //
  // From `sm` (640px): the dot, the title with "company · location" under it,
  // then the date and the actions on the right, aligned to the top. A long title
  // wraps inside its column (`minmax(0,1fr)`) instead of pushing them away.
  //
  // Narrower, the top of the row is the company over the date, with the actions
  // beside both; the title and the location come under them. The buttons are at
  // the same height from the top of every row, whatever the title's length: on
  // Unread a row marked as read leaves the list, and the next one's Read button
  // lands right under the finger. The two small lines are as tall as the buttons,
  // so the title starts right under them (layout D1, picked from sketches).
  //
  // The row under the mouse lightens a little - the `bg-surface` card background
  // with a smooth transition (task 6.19). To keep the text in line with the page
  // heading, the background extends into the page margin: `-mx-4 px-4`. The
  // margin is at least 16px, and `hover:` in Tailwind v4 applies only where there
  // is a mouse.
  return (
    <div className="-mx-4 grid grid-cols-[0.5rem_minmax(0,1fr)_auto] gap-x-2 rounded-lg px-4 py-3 transition-colors hover:bg-surface sm:grid-cols-[0.5rem_minmax(0,1fr)_auto_auto]">
      {/* The "new" dot sits in its own narrow column, inside the text column,
          not in the page margin (UI audit, B3): there it almost touched the edge
          of a phone screen. For a read vacancy the column is empty, so all rows
          line up. Its centre is at the middle of the first line: the company on
          a phone (20px), the title from sm (24px). */}
      <span
        aria-hidden
        className="col-start-1 row-start-1 flex h-5 items-center sm:h-6"
      >
        {vacancy.isRead ? null : (
          <span className="size-2 rounded-full bg-attention" />
        )}
      </span>
      <a
        href={vacancy.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "col-span-2 col-start-2 row-start-3 mt-1.5 self-start underline-offset-2 hover:underline sm:col-span-1 sm:row-start-1 sm:mt-0",
          !vacancy.isRead && "font-semibold",
          isMuted && "text-muted",
        )}
      >
        {vacancy.title}
      </a>
      {/* "Company · city": the company in the main colour, the city muted, a
          separator between them (audit, B3) - before, both had the same colour
          and read as one phrase. On a phone the wrapper is `contents`: the
          company goes to the top line, the city under the title. */}
      <div className="contents text-hint text-muted sm:col-start-2 sm:row-start-2 sm:mt-1 sm:flex sm:flex-wrap sm:gap-x-2">
        <span
          className={cn(
            "col-start-2 row-start-1 truncate font-medium sm:overflow-visible sm:whitespace-normal",
            !isMuted && "text-foreground",
          )}
        >
          {vacancy.companyName}
        </span>
        <span aria-hidden className="hidden sm:inline">
          ·
        </span>
        {/* The dash is not translated: it is not a word but a "no data" sign. */}
        <span className="col-span-2 col-start-2 row-start-4 mt-0.5 sm:mt-0">
          {vacancy.location ?? "—"}
        </span>
      </div>
      {/* An absolute date in the user's locale: the relative format stays for
          "Last checked". The time zone is the one next-intl passes from the
          server, so server and client text match. Closed is a status of the
          vacancy, so it stands by the date and never breaks the title off its
          company. On the narrowest phones it goes under the date instead of
          breaking the date into several lines. */}
      <div className="col-start-2 row-start-2 flex flex-wrap items-center gap-x-2 sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:ml-4 sm:h-8 sm:self-start">
        <time
          dateTime={vacancy.firstDetectedAt.toISOString()}
          className="text-hint whitespace-nowrap text-muted tabular-nums"
        >
          {format.dateTime(vacancy.firstDetectedAt, { dateStyle: "medium" })}
        </time>
        {vacancy.closedAt === null ? null : (
          <Chip size="sm" color="warning" variant="primary">
            {t("closed")}
          </Chip>
        )}
      </div>
      <div className="col-start-3 row-span-2 row-start-1 self-center sm:col-start-4 sm:ml-2 sm:self-start">
        <VacancyActions
          vacancy={vacancy}
          onMark={onMark}
          showsApplied={showsApplied}
        />
      </div>
    </div>
  );
}
