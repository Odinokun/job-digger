/**
 * Sign-in through Google with oauth4webapi: the authorization code flow with
 * PKCE, state and nonce. The rules are in the README.md next to this file,
 * "Google".
 */
import * as oauth from "oauth4webapi";

import type { AuthConfig } from "./auth-config.ts";

/**
 * Google's endpoints from its discovery document
 * (https://accounts.google.com/.well-known/openid-configuration), fixed here
 * so that a sign-in makes no discovery request.
 */
const GOOGLE: oauth.AuthorizationServer = {
  issuer: "https://accounts.google.com",
  authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  token_endpoint: "https://oauth2.googleapis.com/token",
  id_token_signing_alg_values_supported: ["RS256"],
};

/** Kept in a short-lived cookie between the redirect and the callback. */
export interface PendingSignIn {
  verifier: string;
  state: string;
  nonce: string;
}

export interface GoogleSignInStart {
  url: URL;
  pending: PendingSignIn;
}

export async function startGoogleSignIn({
  clientId,
  redirectUri,
}: {
  clientId: string;
  redirectUri: string;
}): Promise<GoogleSignInStart> {
  const pending: PendingSignIn = {
    verifier: oauth.generateRandomCodeVerifier(),
    state: oauth.generateRandomState(),
    nonce: oauth.generateRandomNonce(),
  };

  const url = new URL(GOOGLE.authorization_endpoint!);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email");
  url.searchParams.set(
    "code_challenge",
    await oauth.calculatePKCECodeChallenge(pending.verifier),
  );
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", pending.state);
  url.searchParams.set("nonce", pending.nonce);

  return { url, pending };
}

/**
 * Checks Google's answer on the callback, exchanges the code and returns the
 * email in lower case. Throws on anything else: a cancelled sign-in, another
 * state or nonce, an unverified email. The allow-list is the caller's check.
 */
export async function finishGoogleSignIn({
  config,
  redirectUri,
  currentUrl,
  pending,
  fetch,
}: {
  config: AuthConfig;
  redirectUri: string;
  currentUrl: URL;
  pending: PendingSignIn;
  /** Tests only: a fake token endpoint. */
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}): Promise<string> {
  const client: oauth.Client = { client_id: config.clientId };

  const params = oauth.validateAuthResponse(
    GOOGLE,
    client,
    currentUrl,
    pending.state,
  );

  const response = await oauth.authorizationCodeGrantRequest(
    GOOGLE,
    client,
    oauth.ClientSecretPost(config.clientSecret),
    params,
    redirectUri,
    pending.verifier,
    {
      signal: AbortSignal.timeout(10_000),
      ...(fetch ? { [oauth.customFetch]: fetch } : {}),
    },
  );

  // The ID token comes straight from Google's token endpoint over HTTPS, so its
  // signature is not checked; iss, aud, exp and nonce are.
  const result = await oauth.processAuthorizationCodeResponse(
    GOOGLE,
    client,
    response,
    { expectedNonce: pending.nonce, requireIdToken: true },
  );
  const claims = oauth.getValidatedIdTokenClaims(result);

  if (typeof claims?.email !== "string" || claims.email === "") {
    throw new Error("Google returned no email");
  }
  // A boolean by the OpenID spec; Google's docs sample shows the string "true".
  if (claims.email_verified !== true && claims.email_verified !== "true") {
    throw new Error("Google returned an unverified email");
  }

  return claims.email.toLowerCase();
}
