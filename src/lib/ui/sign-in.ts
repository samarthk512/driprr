/** Codes the server puts in /sign-in?error=. */
export const SIGN_IN_ERRORS = {
  link_expired: "That link has expired or was already used. Send yourself a new one.",
  not_invited:
    "That address is not on the tester list. This app is invite-only for now: ask the person who told you about it to add you, or use another address.",
  sign_in_failed: "Sign-in did not finish. Try again.",
} as const;

export function signInErrorCopy(code: string | null): string | null {
  if (!code) return null;
  return Object.hasOwn(SIGN_IN_ERRORS, code) ? SIGN_IN_ERRORS[code as keyof typeof SIGN_IN_ERRORS] : SIGN_IN_ERRORS.sign_in_failed;
}

interface AuthFailure {
  message: string;
  code?: string;
  status?: number;
}

/** What went wrong when asking for an email link. */
export function emailLinkErrorCopy(error: AuthFailure): string {
  // The invite check is a database trigger, and Supabase reports it only with this general message.
  if (/database error (saving|creating) new user/i.test(error.message) || error.code === "signup_disabled") {
    return SIGN_IN_ERRORS.not_invited;
  }
  if (error.status === 429 || error.code?.includes("rate_limit")) {
    return "Too many links were sent just now. Wait a few minutes, then try again.";
  }
  if (error.code === "email_address_invalid" || error.code === "validation_failed") {
    return "That does not look like an email address. Check it and try again.";
  }
  if (!error.status) return "No connection. Check your signal and try again.";
  return "The link could not be sent. Try again in a minute.";
}
