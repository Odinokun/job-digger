/**
 * Sign-in settings from ENV. The rules are in the README.md next to this file.
 */

export interface AuthConfig {
  clientId: string;
  clientSecret: string;
  /** Lower-case emails that may sign in. */
  allowedEmails: ReadonlySet<string>;
}

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Returns null where sign-in is off: everywhere but Vercel, which sets
 * `VERCEL=1` at runtime. On Vercel a missing value stops the request instead of
 * letting it through unprotected.
 */
export function readAuthConfig(env: Env): AuthConfig | null {
  if (!env.VERCEL) return null;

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
