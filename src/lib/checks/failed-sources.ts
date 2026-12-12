/**
 * A row of the Failed Sources Drawer (src/server/checks/README.md). The type is
 * shared: the server returns it (`server/checks/failed-sources.ts`), and the client
 * shows it.
 */

/** The failure reason - from `check_tasks.error`, without technical details. */
export type FailureReason =
  | "not-found"
  | "unreadable"
  | "bad-status"
  | "fetch-failed"
  | "stalled"
  | "abandoned"
  | "crashed";

const REASON_KEYS = {
  "not-found": "notFound",
  unreadable: "unreadable",
  "bad-status": "badStatus",
  "fetch-failed": "fetchFailed",
  stalled: "stalled",
  abandoned: "abandoned",
  crashed: "crashed",
} as const satisfies Record<FailureReason, string>;

/**
 * The key of the reason's text in `FailedSources.reasons` (messages/*.json). The
 * drawer and the company card word a failure the same way.
 */
export function failureReasonKey(
  reason: FailureReason,
): (typeof REASON_KEYS)[FailureReason] {
  return REASON_KEYS[reason];
}

/**
 * Why a source's last check failed, as the card shows it (task
 * source-error-visible): from `career_sources.last_error`, which holds only
 * parser errors, so the queue's own reasons never come up here.
 */
export interface SourceFailure {
  reason: Extract<
    FailureReason,
    "not-found" | "unreadable" | "bad-status" | "fetch-failed"
  >;
  /** The site's response code - only for `bad-status`. */
  httpStatus: number | null;
}

export interface FailedSource {
  sourceId: string;
  companyName: string;
  url: string;
  /** The source label, if the user gave one. */
  label: string | null;
  reason: FailureReason;
  /** The site's response code - only for `bad-status`. */
  httpStatus: number | null;
  /** A Retry is queued and has not finished yet. */
  isRetrying: boolean;
}

export interface FailedSourcesList {
  items: FailedSource[];
  /** Retry is available only after the general check has finished. */
  canRetry: boolean;
}
