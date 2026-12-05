import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { readAuthConfig } from "@/server/auth/auth-config";
import { findSessionUser } from "@/server/auth/sessions";
import { SESSION_COOKIE, SIGN_IN_PATH } from "@/server/auth/sign-in-routes";
import { getDb } from "@/server/db/client";
import { getSystemUser, type User } from "@/server/db/system-user";

/**
 * Who is looking: locally sign-in is off, and the app runs as the system user;
 * on Vercel it is the session's user, or nobody.
 */
export type Viewer =
  { signInOn: false } | { signInOn: true; user: User | null };

/**
 * The session and the allow-list are checked on every request
 * (src/server/auth/README.md, "Sessions"); React `cache` makes it one check per
 * render, however many components ask.
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  const config = readAuthConfig(process.env);
  if (!config) return { signInOn: false };

  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  const user = await findSessionUser(getDb(), {
    token,
    now: new Date(),
    config,
  });
  return { signInOn: true, user };
});

/**
 * The user whose data a page or a Server Action works with. Without a session
 * on Vercel it sends the browser to the sign-in page.
 */
export async function getCurrentUser(): Promise<User> {
  const user = await getRequestUser();
  if (!user) redirect(SIGN_IN_PATH);
  return user;
}

/**
 * The same user for an API route, which answers 401 on null rather than
 * redirecting: its caller is `fetch` from a page, not a browser navigation.
 */
export async function getRequestUser(): Promise<User | null> {
  const viewer = await getViewer();
  if (!viewer.signInOn) return getSystemUser(getDb());
  return viewer.user;
}
