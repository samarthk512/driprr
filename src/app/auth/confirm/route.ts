import type { EmailOtpType } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { redirectTo, safeNextPath, signInErrorFromParams, signInErrorPath } from "@/lib/supabase/redirect";
import { createClient } from "@/lib/supabase/server";

const EMAIL_TYPES: readonly EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

/** Email links that carry a token_hash. Unlike the PKCE code, these work in any browser. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash");
  const type = EMAIL_TYPES.find((known) => known === params.get("type"));
  if (!tokenHash || !type) {
    return redirectTo(signInErrorPath(params.has("error") ? signInErrorFromParams(params) : "link_expired"));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return redirectTo(signInErrorPath("link_expired"));
  return redirectTo(safeNextPath(params.get("next")));
}
