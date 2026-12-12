/**
 * The SmartRecruiters parser: vacancies from the public Posting API
 * (https://developers.smartrecruiters.com/docs/posting-api).
 */
import type { HttpClient } from "../http/client.ts";
import {
  collectVacancies,
  fetchJson,
  isRecord,
  UNREADABLE,
  type ReadVacancy,
} from "./shared.ts";
import { pagesToRead, type ReadDepth } from "./vacancies-to-check.ts";
import type { ParsedVacancy, ParseResult } from "./types.ts";

/** Hosts of the public career pages: `careers.` shows the list, `jobs.` a vacancy. */
const BOARD_HOSTS = new Set([
  "careers.smartrecruiters.com",
  "jobs.smartrecruiters.com",
]);

/**
 * The company identifier from a source address, or `null` if the address is not
 * a SmartRecruiters career page. The identifier is the first path segment of the
 * careers page (`careers.smartrecruiters.com/Playtech`) and of a vacancy
 * (`jobs.smartrecruiters.com/Playtech/744000158486380-game-artist-animator`).
 */
export function smartRecruitersCompany(sourceUrl: string): string | null {
  let url: URL;

  try {
    url = new URL(sourceUrl);
  } catch {
    return null;
  }

  if (!BOARD_HOSTS.has(url.hostname)) {
    return null;
  }

  const [company] = url.pathname.split("/").filter(Boolean);

  return company ?? null;
}

/**
 * Vacancies from the `GET /v1/companies/{company}/postings` answer: an object
 * with a `content` array.
 *
 * `externalId` is the posting `id`, the title is `name`. The list has no public
 * link, so it is built from the company and the id:
 * `jobs.smartrecruiters.com/{company}/{id}` opens the vacancy page. The location
 * is `location.fullLocation` without empty and repeated parts ("Tallinn, ,
 * Estonia" → "Tallinn, Estonia"), with a "remote" note for `remote: true`.
 */
export function parseSmartRecruitersPostings(answer: unknown): ParseResult {
  if (!isRecord(answer) || !Array.isArray(answer.content)) {
    return UNREADABLE;
  }

  return collectVacancies(answer.content, toVacancy);
}

const toVacancy: ReadVacancy = (posting) => {
  const { id, name, company } = posting;
  const identifier = isRecord(company) ? company.identifier : undefined;

  if (
    typeof id !== "string" ||
    id.trim() === "" ||
    typeof name !== "string" ||
    typeof identifier !== "string" ||
    identifier.trim() === ""
  ) {
    return "broken";
  }

  if (name.trim() === "") {
    return "skip";
  }

  return {
    externalId: id,
    title: name.trim(),
    url: `https://jobs.smartrecruiters.com/${encodeURIComponent(identifier)}/${encodeURIComponent(id)}`,
    location: isRecord(posting.location) ? placeOf(posting.location) : null,
  };
};

function placeOf(location: Record<string, unknown>): string | null {
  const parts =
    typeof location.fullLocation === "string"
      ? location.fullLocation.split(",").map((part) => part.trim())
      : [];
  const place = [...new Set(parts.filter((part) => part !== ""))];
  const remote = location.remote === true;

  if (place.length === 0) {
    return remote ? "remote" : null;
  }

  return remote ? `${place.join(", ")}, remote` : place.join(", ");
}

/** The largest page the Posting API gives (its `limit` is at most 100). */
export const SMARTRECRUITERS_PAGE_SIZE = 100;

/**
 * Vacancies of a career source on SmartRecruiters: the company from the
 * address, API pages through the HTTP client (`offset`/`limit`) and parsing of
 * each. An address without a company is `unreadable` without any request.
 *
 * A failure of any page is a failure of the whole source, as with Lever: half a
 * list would look like "the other vacancies are gone".
 */
export async function readSmartRecruiters(
  sourceUrl: string,
  client: HttpClient,
  {
    pageSize = SMARTRECRUITERS_PAGE_SIZE,
    depth = "full",
    maxPages = pagesToRead({ pageSize, depth }),
  }: { pageSize?: number; depth?: ReadDepth; maxPages?: number } = {},
): Promise<ParseResult> {
  const company = smartRecruitersCompany(sourceUrl);

  if (company === null) {
    return UNREADABLE;
  }

  const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings`;
  const vacancies: ParsedVacancy[] = [];
  let skipped = 0;
  // Becomes `false` only when the list ended by itself, not at the limit.
  let truncated = true;

  for (let page = 0; page < maxPages; page += 1) {
    const offset = page * pageSize;
    const fetched = await fetchJson(
      client,
      `${base}?limit=${pageSize}&offset=${offset}`,
    );

    if (!fetched.ok) {
      return fetched;
    }

    const parsed = parseSmartRecruitersPostings(fetched.answer);

    if (!parsed.ok) {
      return parsed;
    }

    vacancies.push(...parsed.vacancies);
    skipped += parsed.skipped;

    // The answer says how many postings there are in all, so a full last page
    // needs no extra request. An incomplete page is the last as well.
    const read = offset + parsed.vacancies.length + parsed.skipped;
    const total = isRecord(fetched.answer) ? fetched.answer.totalFound : null;
    if (
      parsed.vacancies.length + parsed.skipped < pageSize ||
      (typeof total === "number" && read >= total)
    ) {
      truncated = false;
      break;
    }
  }

  return truncated
    ? { ok: true, vacancies, skipped, truncated: true }
    : { ok: true, vacancies, skipped };
}
