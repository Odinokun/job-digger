import { readAuthConfig } from "@/server/auth/auth-config";
import { handleGoogleStart } from "@/server/auth/sign-in-routes";

/** Sends the browser to Google (src/server/auth/README.md). 404 locally. */
export async function GET(request: Request): Promise<Response> {
  return handleGoogleStart(request, { config: readAuthConfig(process.env) });
}
