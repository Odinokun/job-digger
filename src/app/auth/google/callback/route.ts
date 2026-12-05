import { readAuthConfig } from "@/server/auth/auth-config";
import { finishGoogleSignIn } from "@/server/auth/google";
import { signIn } from "@/server/auth/sessions";
import { handleGoogleCallback } from "@/server/auth/sign-in-routes";
import { getDb } from "@/server/db/client";

/** Google's redirect back after sign-in (src/server/auth/README.md). 404 locally. */
export async function GET(request: Request): Promise<Response> {
  return handleGoogleCallback(request, {
    config: readAuthConfig(process.env),
    now: new Date(),
    finish: finishGoogleSignIn,
    signIn: (options) => signIn(getDb(), options),
  });
}
