import { expect, test } from "vitest";
import {
  ACCESS_COOKIE_MAXIMUM_AGE_SECONDS,
  MAXIMUM_BROWSER_ACCOUNTS,
  accessCookieAttributes,
  accessCookieDomain,
  accessCookieNames,
  cookieHeader,
  parseAccessTokens,
} from "@sharadox/account-web-library/access-cookie";

const token = (letter: string) => letter.repeat(43);

test("production's names apart from every other deployment's, exactly as the sites write them", () => {
  expect(accessCookieNames("production")).toEqual({ access: "__Secure-access", current: "__Secure-access-current" });
  for (const environment of ["preview", "development"] as const)
    expect(accessCookieNames(environment)).toEqual({
      access: "__Secure-development-access",
      current: "__Secure-development-access-current",
    });
});

test("the attributes: Secure, HttpOnly, SameSite=Lax, Path=/, the site's domain, 400 days", () => {
  expect(ACCESS_COOKIE_MAXIMUM_AGE_SECONDS).toBe(400 * 86_400);
  expect(accessCookieAttributes({ domain: "micaelpires.com" })).toEqual({
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    domain: "micaelpires.com",
    maxAge: 400 * 86_400,
  });
  expect(accessCookieAttributes({ domain: "micaelpires.com", maxAge: 0 }).maxAge).toBe(0);
  // No domain (a local server): host-only.
  expect(accessCookieAttributes({ domain: undefined })).not.toHaveProperty("domain");
});

test("the domain of a host among the site's domains, none elsewhere", () => {
  const domains = ["micaelpires.com"];
  expect(accessCookieDomain("development.application.micaelpires.com", domains)).toBe("micaelpires.com");
  expect(accessCookieDomain("micaelpires.com:443", domains)).toBe("micaelpires.com");
  expect(accessCookieDomain("APPLICATION.MicaelPires.com", domains)).toBe("micaelpires.com");
  expect(accessCookieDomain("evilmicaelpires.com", domains)).toBeUndefined();
  expect(accessCookieDomain("localhost:3000", domains)).toBeUndefined();
  expect(accessCookieDomain(null, domains)).toBeUndefined();
});

test("a Set-Cookie header with every attribute, a deletion when the age is 0", () => {
  expect(cookieHeader("__Secure-access", "a.b", accessCookieAttributes({ domain: "micaelpires.com" }))).toBe(
    "__Secure-access=a.b; Domain=micaelpires.com; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax",
  );
  expect(
    cookieHeader("__Host-ticket", "x y", { secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 }),
  ).toBe("__Host-ticket=x%20y; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
  expect(cookieHeader("plain", "v", { path: "/" })).toBe("plain=v; Path=/");
  expect(cookieHeader("strict", "v", { sameSite: "strict" })).toBe("strict=v; SameSite=Strict");
  expect(cookieHeader("none", "v", { sameSite: "none", secure: true })).toBe("none=v; Secure; SameSite=None");
});

test("the well-formed tokens of a cookie, each once at its newest place, the newest five", () => {
  expect(MAXIMUM_BROWSER_ACCOUNTS).toBe(5);
  expect(parseAccessTokens(undefined)).toEqual([]);
  expect(parseAccessTokens(`${token("a")}..short.${token("b")}.${token("a")}`)).toEqual([token("b"), token("a")]);
  const many = ["a", "b", "c", "d", "e", "f", "g"].map(token);
  expect(parseAccessTokens(many.join("."))).toEqual(many.slice(2));
});
