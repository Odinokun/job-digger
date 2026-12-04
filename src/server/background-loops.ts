/**
 * Whether this process may start the background loops: the queue worker and the
 * auto-check schedule (src/server/README.md).
 *
 * The loops are timers that live as long as the server process. On Vercel a
 * function lives only while it serves a request, so a loop there would stop in the
 * middle of a task. Vercel sets `VERCEL=1` at build time and at runtime
 * (https://vercel.com/docs/environment-variables/system-environment-variables).
 */
export function shouldRunBackgroundLoops(
  env: Readonly<Record<string, string | undefined>>,
): boolean {
  return !env.VERCEL;
}
