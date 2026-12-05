/**
 * Sign-in settings from ENV. The rules are in the README.md next to this file.
 */

export interface AuthConfig {
  /**
   * The production address, `https://` plus Vercel's VERCEL_PROJECT_PRODUCTION_URL:
   * the Google redirect and the redirects after sign-in use it, never the
   * request's host.
   */
  origin: string;
  clientId: string;
  clientSecret: string;
  /** Lower-case emails that may sign in. */
  allowedEmails: ReadonlySet<string>;
}

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Sign-in is on only on Vercel, which sets `VERCEL=1` at runtime. Locally the
 * server listens on 127.0.0.1 only, and the app runs as the system user.
 */
export function isSignInOn(env: Env): boolean {
  return Boolean(env.VERCEL);
}

/**
 * Returns null where sign-in is off: everywhere but Vercel, which sets
 * `VERCEL=1` at runtime. On Vercel a missing value stops the request instead of
 * letting it through unprotected.
 */
export function readAuthConfig(env: Env): AuthConfig | null {
  if (!isSignInOn(env)) return null;

  const allowedEmails = new Set(
    required(env, "AUTH_ALLOWED_EMAILS")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry !== ""),
  );

  for (const entry of allowedEmails) {
    // The entry is not echoed: the list is personal data.
    if (!/^[^\s@]+@[^\s@]+$/.test(entry)) {
      throw new Error("AUTH_ALLOWED_EMAILS has an entry that is not an email");
    }
  }

  return {
    origin: `https://${required(env, "VERCEL_PROJECT_PRODUCTION_URL")}`,
    clientId: required(env, "GOOGLE_CLIENT_ID"),
    clientSecret: required(env, "GOOGLE_CLIENT_SECRET"),
    allowedEmails,
  };
}

export function isAllowedEmail(config: AuthConfig, email: string): boolean {
  return config.allowedEmails.has(email.toLowerCase());
}

function required(env: Env, name: string): string {
  const value = env[name]?.trim() ?? "";
  if (value.replaceAll(",", "").trim() === "") {
    throw new Error(`${name} is required on Vercel`);
  }
  return value;
}
