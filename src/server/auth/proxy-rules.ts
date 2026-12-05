/**
 * What `src/proxy.ts` does with a request: the optimistic check of the
 * README.md next to this file, "Proxy".
 */

export type ProxyDecision = "pass" | "sign-in" | "unauthorized";

/**
 * Open without a session: the sign-in itself, and the two routes a secret
 * protects (GitHub Actions and the app call them, not a browser).
 */
const OPEN_PATHS = new Set([
  "/sign-in",
  "/auth/google",
  "/auth/google/callback",
  "/api/schedule",
  "/api/queue",
]);

export function proxyDecision({
  pathname,
  hasSession,
  signInOn,
}: {
  pathname: string;
  /** Only whether the cookie is there: the proxy does not touch the database. */
  hasSession: boolean;
  signInOn: boolean;
}): ProxyDecision {
  if (!signInOn || hasSession || OPEN_PATHS.has(pathname)) return "pass";
  return pathname.startsWith("/api/") ? "unauthorized" : "sign-in";
}
