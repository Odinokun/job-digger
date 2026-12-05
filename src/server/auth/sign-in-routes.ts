/**
 * The two sign-in routes, `/auth/google` and `/auth/google/callback`, as plain
 * functions of a Request. The rules are in the README.md next to this file,
 * "Routes and cookies".
 */
import type { AuthConfig } from "./auth-config.ts";
import { isAllowedEmail } from "./auth-config.ts";
import {
  type finishGoogleSignIn,
  type PendingSignIn,
  startGoogleSignIn,
} from "./google.ts";
import type { SignedIn } from "./sessions.ts";

/**
 * `__Host-`: the browser accepts the cookie only with `Secure`, `Path=/` and no
 * `Domain`, so a subdomain cannot set or overwrite it.
 */
export const SESSION_COOKIE = "__Host-jd-session";
export const PENDING_COOKIE = "__Host-jd-sign-in";

export const CALLBACK_PATH = "/auth/google/callback";
export const SIGN_IN_PATH = "/sign-in";

/** Long enough to choose a Google account, short enough not to linger. */
const PENDING_MAX_AGE_S = 600;

export async function handleGoogleStart(
  request: Request,
  { config }: { config: AuthConfig | null },
): Promise<Response> {
  if (!config) return new Response(null, { status: 404 });

  const origin = new URL(request.url).origin;
  const { url, pending } = await startGoogleSignIn({
    clientId: config.clientId,
    redirectUri: origin + CALLBACK_PATH,
  });

  const response = redirect(url.href);
  response.headers.append(
    "set-cookie",
    cookie(
      PENDING_COOKIE,
      encodePending(pending),
      `Max-Age=${PENDING_MAX_AGE_S}`,
    ),
  );
  return response;
}

export interface CallbackDeps {
  config: AuthConfig | null;
  now: Date;
  finish: (
    options: Omit<Parameters<typeof finishGoogleSignIn>[0], "fetch">,
  ) => Promise<string>;
  signIn: (options: { email: string; now: Date }) => Promise<SignedIn>;
}

export async function handleGoogleCallback(
  request: Request,
  { config, now, finish, signIn }: CallbackDeps,
): Promise<Response> {
  if (!config) return new Response(null, { status: 404 });

  const currentUrl = new URL(request.url);
  const origin = currentUrl.origin;
  const pending = decodePending(readCookie(request, PENDING_COOKIE));

  let email: string | null = null;
  if (pending) {
    try {
      email = await finish({
        config,
        redirectUri: origin + CALLBACK_PATH,
        currentUrl,
        pending,
      });
    } catch (error) {
      // The message only: no codes or tokens in the log.
      console.error(
        "Google sign-in failed:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  let response: Response;
  if (email === null) {
    response = redirect(`${origin}${SIGN_IN_PATH}?error=failed`);
  } else if (!isAllowedEmail(config, email)) {
    response = redirect(`${origin}${SIGN_IN_PATH}?error=denied`);
  } else {
    const { token, expiresAt } = await signIn({ email, now });
    response = redirect(`${origin}/`);
    response.headers.append(
      "set-cookie",
      cookie(SESSION_COOKIE, token, `Expires=${expiresAt.toUTCString()}`),
    );
  }

  response.headers.append(
    "set-cookie",
    cookie(PENDING_COOKIE, "", "Max-Age=0"),
  );
  return response;
}

/** The session token from a request's cookies, or an empty string. */
export function readSessionToken(request: Request): string {
  return readCookie(request, SESSION_COOKIE);
}

function redirect(location: string): Response {
  // 303: the browser follows with a GET whatever the original method was.
  return new Response(null, {
    status: 303,
    headers: { location, "cache-control": "no-store" },
  });
}

/** `SameSite=Lax`: Google's redirect back is a top-level GET, which Lax allows. */
export function cookie(name: string, value: string, lifetime: string): string {
  return `${name}=${value}; Path=/; ${lifetime}; HttpOnly; Secure; SameSite=Lax`;
}

function readCookie(request: Request, name: string): string {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

function encodePending(pending: PendingSignIn): string {
  return Buffer.from(JSON.stringify(pending)).toString("base64url");
}

function decodePending(value: string): PendingSignIn | null {
  if (value === "") return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(value, "base64url").toString(),
    );
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as PendingSignIn).verifier === "string" &&
      typeof (parsed as PendingSignIn).state === "string" &&
      typeof (parsed as PendingSignIn).nonce === "string"
    ) {
      return parsed as PendingSignIn;
    }
  } catch {
    // Falls through: a broken cookie is the same as none.
  }
  return null;
}
