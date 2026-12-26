import { describe, expect, it } from "vitest";
import { redirectTo, safeNextPath, signInErrorFromParams } from "./redirect";

describe("safeNextPath", () => {
  it.each(["/", "/wardrobe", "/items/1?tab=a&x=%2F%2Fevil.com#top", "/authors"])("keeps %s", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    null, "", "wardrobe", "https://evil.com", "//evil.com", "///evil.com", "/\\evil.com", "\\\\evil.com", "/\t/evil.com",
    "/.//evil.com", "/a/..//evil.com", "/%2e//evil.com", "javascript:alert(1)", " /x", "/x\r\nSet-Cookie: a=b",
    "/sign-in", "/auth/callback?code=1", "/x/../auth/confirm", "/api/garments", `/${"a".repeat(3000)}`,
  ])("replaces %j", (path) => {
    expect(safeNextPath(path)).toBe("/");
  });
});

it("redirects with a relative, uncached 303", () => {
  const response = redirectTo("/wardrobe");
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/wardrobe");
  expect(response.headers.get("cache-control")).toContain("no-store");
});

it("maps Supabase errors to short codes", () => {
  const code = (query: string) => signInErrorFromParams(new URLSearchParams(query));
  expect(code("error=access_denied&error_code=otp_expired")).toBe("link_expired");
  expect(code("error=server_error&error_description=Database+error+saving+new+user")).toBe("not_invited");
  expect(code("error=access_denied")).toBe("sign_in_failed");
  expect(code("")).toBe("sign_in_failed");
});
