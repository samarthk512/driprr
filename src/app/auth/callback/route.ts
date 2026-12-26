import type { NextRequest } from "next/server";
import { redirectTo, safeNextPath, signInErrorFromParams, signInErrorPath } from "@/lib/supabase/redirect";
import { createClient } from "@/lib/supabase/server";

/** OAuth and PKCE email links come back here with a one-time code. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (!code) return redirectTo(signInErrorPath(signInErrorFromParams(params)));

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  // Fails when the link is old, already used, or opened in a different browser.
  if (error) return redirectTo(signInErrorPath("link_expired"));
  return redirectTo(safeNextPath(params.get("next")));
}
