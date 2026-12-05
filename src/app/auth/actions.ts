"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { readAuthConfig } from "@/server/auth/auth-config";
import { signOut } from "@/server/auth/sessions";
import { SESSION_COOKIE, SIGN_IN_PATH } from "@/server/auth/sign-in-routes";
import { getDb } from "@/server/db/client";

/**
 * Removes this browser's session and its cookie (src/server/auth/README.md,
 * "Sessions"). Does nothing where sign-in is off.
 */
export async function signOutAction(): Promise<void> {
  if (!readAuthConfig(process.env)) return;

  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value ?? "";
  if (token !== "") await signOut(getDb(), token);

  // The same attributes as when it was set: a `__Host-` cookie is replaced only
  // with `Secure` and `Path=/`.
  store.set(SESSION_COOKIE, "", {
    path: "/",
    maxAge: 0,
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  });
  redirect(SIGN_IN_PATH);
}
