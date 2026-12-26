import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { ApiError } from "@/lib/domain/garment";
import { supabaseEnv } from "@/lib/supabase/env";

/**
 * Refreshes the Supabase session and turns signed-out visitors away. This is a convenience, not the
 * security boundary: every route handler checks the user itself and the database enforces ownership.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        // Pass the new tokens on to the page being rendered, and back to the browser.
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });

  // Do not run other code between creating the client and this call: it is what refreshes the session.
  const { data, error } = await supabase.auth.getClaims();
  if (!error && data?.claims.sub) return response;

  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname)) return response;

  let refusal: NextResponse;
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    const body: ApiError = { error: { code: "unauthenticated", message: "Please sign in." } };
    refusal = NextResponse.json(body, { status: 401 });
  } else {
    const signIn = request.nextUrl.clone();
    signIn.pathname = "/sign-in";
    signIn.search = "";
    if (pathname !== "/") signIn.searchParams.set("next", pathname + search);
    refusal = NextResponse.redirect(signIn);
  }
  // Keep any cookie changes, such as an expired session being cleared.
  for (const cookie of response.cookies.getAll()) refusal.cookies.set(cookie);
  refusal.headers.set("Cache-Control", "private, no-store");
  return refusal;
}

function isPublicPath(pathname: string): boolean {
  return /^\/(sign-in|auth)(\/|$)/.test(pathname);
}

export const config = {
  matcher: [
    // Everything except Next's own assets and files served from public/.
    "/((?!_next/static|_next/image|models/|(?!api/).*\\.(?:ico|png|jpg|jpeg|webp|avif|gif|svg|webmanifest|wasm|mjs|js|css|onnx|txt|woff2?)$).*)",
  ],
};
