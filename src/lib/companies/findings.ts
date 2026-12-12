/**
 * Rules for Find pages findings shared by the server and the Add company modal.
 *
 * The types are structural: the finding itself (`Finding` in
 * `src/server/discovery`) is a server type, and this folder imports nothing
 * from `src/server`.
 */

/** What these rules read in a finding. */
export interface ListedFinding {
  via: "site" | "name";
  ownership: { kind: string } | null;
  trial: { kind: string };
  /** Another company of the user that tracks the page, or `null`. */
  trackedIn: unknown;
}

/**
 * Whether a finding can be trusted without a human check: the company site
 * leads to it itself, or the board found by name leads to the company site (the
 * author's decision of 19.11.2026, tasks/5.05-page-ownership-check.md).
 */
export function isReliableFinding(
  finding: Pick<ListedFinding, "via" | "ownership">,
): boolean {
  return finding.via === "site" || finding.ownership?.kind === "confirmed";
}

/**
 * Whether a finding can become a career page in the Add modal: it was read,
 * and no other company tracks it - Save would refuse it with `source-taken`
 * anyway (task 5.08).
 */
export function canAddFinding(finding: ListedFinding): boolean {
  return finding.trial.kind === "read" && finding.trackedIn === null;
}

/**
 * Whether Find pages in the Add modal puts a finding into the career pages
 * list by itself (task career-pages-multi-add): a reliable one that can be
 * added. A doubtful one waits for the user's Add button.
 */
export function joinsListByItself(finding: ListedFinding): boolean {
  return canAddFinding(finding) && isReliableFinding(finding);
}
