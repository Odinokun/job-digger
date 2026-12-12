import { normalizeCompanyUrl } from "./url.ts";

/**
 * The addresses in text pasted into one address field of the career pages
 * list (task career-pages-multi-add): a column copied from a spreadsheet or
 * notes becomes one row per address. An address has no whitespace in it, so
 * any run of whitespace separates two of them.
 */
export function splitPastedAddresses(text: string): string[] {
  return text.split(/\s+/).filter((part) => part !== "");
}

/**
 * Whether one of the rows already holds this address, compared in the
 * normalized form: Find pages uses it to say a finding is "In the list"
 * instead of offering to add it again.
 */
export function listsAddress(urls: string[], url: string): boolean {
  const wanted = normalizeCompanyUrl(url.trim());

  return (
    wanted.ok &&
    urls.some((row) => {
      const normalized = normalizeCompanyUrl(row.trim());

      return normalized.ok && normalized.url === wanted.url;
    })
  );
}

/**
 * The rows of the list that repeat an earlier row: the same page, compared in
 * the normalized form the server uses, so `www.` and a trailing slash do not
 * make a second page, while another query does (card 2.16). Blank rows and
 * unusable addresses are never repeats: they have their own messages.
 */
export function repeatedRows(urls: string[]): Set<number> {
  const seen = new Set<string>();
  const repeated = new Set<number>();

  for (const [index, url] of urls.entries()) {
    const normalized = normalizeCompanyUrl(url.trim());

    if (!normalized.ok) {
      continue;
    }

    if (seen.has(normalized.url)) {
      repeated.add(index);
    } else {
      seen.add(normalized.url);
    }
  }

  return repeated;
}
