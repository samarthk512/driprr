import { expect, it } from "vitest";
import { emailLinkErrorCopy, SIGN_IN_ERRORS, signInErrorCopy } from "./sign-in";

it("explains known codes and has a fallback for the rest", () => {
  expect(signInErrorCopy(null)).toBeNull();
  expect(signInErrorCopy("not_invited")).toBe(SIGN_IN_ERRORS.not_invited);
  expect(signInErrorCopy("toString")).toBe(SIGN_IN_ERRORS.sign_in_failed);
});

it("tells an address that is not invited apart from other failures", () => {
  const copy = (message: string, status?: number, code?: string) => emailLinkErrorCopy({ message, status, code });
  expect(copy("Database error saving new user", 500, "unexpected_failure")).toBe(SIGN_IN_ERRORS.not_invited);
  expect(copy("slow down", 429, "over_email_send_rate_limit")).toMatch(/Wait a few minutes/);
  expect(copy("Failed to fetch")).toMatch(/No connection/);
  expect(copy("boom", 500)).toMatch(/could not be sent/);
});
