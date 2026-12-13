/**
 * UI languages. The codes are BCP 47 (RFC 5646) language subtags: "uk" is the
 * Ukrainian language, not a country; a region ("uk-UA") is not needed, because we
 * have no variants of one language.
 */
export const locales = ["en", "uk"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "en";

/** The name of the cookie that stores the chosen language. */
export const localeCookieName = "locale";

export function isSupportedLocale(value: unknown): value is Locale {
  return locales.includes(value as Locale);
}

/**
 * The name of the cookie with the browser's time zone (task 7.18). The browser
 * writes it itself (`time-zone-sync.tsx`): online the server runs in UTC, and
 * without it every date would be shown in UTC.
 */
export const timeZoneCookieName = "time-zone";

/**
 * The longest IANA name is 32 characters (`America/Argentina/ComodRivadavia`);
 * anything much longer is junk and is not worth handing to `Intl`.
 */
const MAX_TIME_ZONE_LENGTH = 64;

/**
 * The time zone from the cookie, or `undefined` when there is none or it is
 * unusable - then next-intl uses the server's time zone. The cookie comes from
 * the client, so the name is checked by formatting with it: `Intl` throws a
 * `RangeError` for a zone it does not know, and next-intl would throw the same.
 */
export function parseTimeZone(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    value === "" ||
    value.length > MAX_TIME_ZONE_LENGTH
  ) {
    return undefined;
  }

  try {
    new Intl.DateTimeFormat("en", { timeZone: value });

    return value;
  } catch {
    return undefined;
  }
}
