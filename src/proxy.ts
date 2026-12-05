import { type NextRequest, NextResponse } from "next/server";

import { isSignInOn } from "@/server/auth/auth-config";
import { proxyDecision } from "@/server/auth/proxy-rules";
import { SESSION_COOKIE, SIGN_IN_PATH } from "@/server/auth/sign-in-routes";

/**
 * The optimistic check on Vercel (src/server/auth/README.md, "Proxy"): without
 * a session cookie a page goes to /sign-in and an API call gets 401. Whether the
 * session is real is checked next to the data, not here.
 */
export function proxy(request: NextRequest): NextResponse {
  const decision = proxyDecision({
    pathname: request.nextUrl.pathname,
    hasSession: request.cookies.has(SESSION_COOKIE),
    signInOn: isSignInOn(process.env),
  });

  if (decision === "sign-in") {
    return NextResponse.redirect(new URL(SIGN_IN_PATH, request.url));
  }
  if (decision === "unauthorized") {
    return new NextResponse(null, { status: 401 });
  }
  return NextResponse.next();
}

export const config = {
  // Static files and the app icons need no session: without them the sign-in
  // page itself would load without its CSS and scripts.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|apple-icon.png).*)",
  ],
};
