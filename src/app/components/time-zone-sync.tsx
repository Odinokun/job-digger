"use client";

import { useTimeZone } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { timeZoneCookieName } from "@/i18n/config";

/**
 * A year, like the language and theme cookies: the zone is rewritten anyway
 * whenever the browser's zone changes.
 */
const TIME_ZONE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * Tells the server the browser's time zone (task 7.18). Online the server runs
 * in UTC, so `i18n/request.ts` takes the zone from the `time-zone` cookie this
 * component writes. Renders nothing.
 *
 * The cookie is written by the browser itself, not by a Server Action: it is not
 * a secret, and the server checks the value anyway (`parseTimeZone`). The page
 * is re-rendered only right after the cookie changed and only when the server
 * formatted dates in another zone - the first visit online, or after
 * travelling; locally the zones already match.
 */
export function TimeZoneSync() {
  const serverTimeZone = useTimeZone();
  const router = useRouter();

  useEffect(() => {
    const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const stored = document.cookie.match(
      new RegExp(`(?:^|;\\s*)${timeZoneCookieName}=([^;]*)`),
    )?.[1];

    if (stored === browserTimeZone) {
      // The server already had this cookie. If it still formatted in another
      // zone, it refused the value, and refreshing again would only loop.
      return;
    }

    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${timeZoneCookieName}=${browserTimeZone}; path=/; max-age=${TIME_ZONE_COOKIE_MAX_AGE}; samesite=lax${secure}`;

    if (serverTimeZone !== browserTimeZone) {
      router.refresh();
    }
  }, [serverTimeZone, router]);

  return null;
}
