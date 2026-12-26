const BASE = "http://internal.invalid";

/**
 * Turns an untrusted `next` value into a same-origin path, or returns the fallback.
 * The result always starts with a single slash, so it cannot point at another site.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || next.length > 2000 || !next.startsWith("/")) return fallback;
  // Browsers treat a backslash as a slash and drop control characters, which can hide "//host".
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return fallback;
  }
  // Checked after parsing too: "/.//host" becomes "//host".
  if (url.origin !== BASE || url.pathname.startsWith("//")) return fallback;
  // These would bounce a freshly signed-in visitor straight back, or show them raw JSON.
  if (/^\/(sign-in|auth|api)(\/|$)/.test(url.pathname)) return fallback;
  return url.pathname + url.search + url.hash;
}

/** Relative Location header, so it is right whatever host the app is served from. */
export function redirectTo(path: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "private, no-store" },
  });
}

export type SignInErrorCode = "link_expired" | "not_invited" | "sign_in_failed";

export function signInErrorPath(code: SignInErrorCode): string {
  return `/sign-in?error=${code}`;
}

/** Maps the error query parameters Supabase adds to a redirect. Their text is never shown or logged. */
export function signInErrorFromParams(params: URLSearchParams): SignInErrorCode {
  const code = params.get("error_code");
  if (code === "otp_expired" || code === "flow_state_expired" || code === "flow_state_not_found") return "link_expired";
  // The invite trigger makes Supabase fail with this generic message.
  if (/database error (saving|creating) new user/i.test(params.get("error_description") ?? "")) return "not_invited";
  if (code === "signup_disabled") return "not_invited";
  return "sign_in_failed";
}
