import { expect, test } from "vitest";
import {
  isReturnAddressPattern,
  matchesReturnAddressPattern,
} from "@sharadox/account-web-library/return-address-pattern";

const PATTERN = "https://*.development.application.micaelpires.com/api/sign-in/complete";

test("a pattern is https, one leading * label before .development., a host and a path, nothing else", () => {
  expect(isReturnAddressPattern(PATTERN)).toBe(true);
  expect(isReturnAddressPattern("https://*.development.micaelpires.com/back")).toBe(true);
  for (const refused of [
    "https://application.micaelpires.com/api/sign-in/complete", // exact, not a pattern
    "http://*.development.application.micaelpires.com/back", // http
    "https://*.application.micaelpires.com/back", // no .development.
    "https://*.development.com/back", // no host after development but the top level
    "https://*.*.development.micaelpires.com/back", // two stars
    "https://a*.development.micaelpires.com/back", // a star inside a label
    "https://x.*.development.micaelpires.com/back", // not leading
    "https://*.development.micaelpires.com/back?next=x", // a query
    "https://*.development.micaelpires.com/back#x", // a fragment
    "https://user@*.development.micaelpires.com/back", // credentials
    "https://*.development.micaelpires.com:8443/back", // a port
    "https://*.development.MicaelPires.com/back", // not lowercase (not in its own normal form)
    "https://*.development.micaelpires.com/a/../back", // not in its own normal form
    "https://*.development.micaelpires..com/back", // an empty label
    `https://*.development.micaelpires.com/${"a".repeat(2000)}`, // too long
    "not an address",
  ])
    expect(isReturnAddressPattern(refused), refused).toBe(false);
});

test("the star stands for a branch's labels, letters, digits and hyphens, never index", () => {
  const matches = (address: string) => matchesReturnAddressPattern(PATTERN, address);
  expect(matches("https://relying-party.development.application.micaelpires.com/api/sign-in/complete")).toBe(true);
  expect(matches("https://finance-area.development.application.micaelpires.com/api/sign-in/complete")).toBe(true);
  expect(matches("https://2026.development.application.micaelpires.com/api/sign-in/complete")).toBe(true);
  // A branch name with dots of its own (`a.b.development`).
  expect(matches("https://a.b.development.application.micaelpires.com/api/sign-in/complete")).toBe(true);
  for (const refused of [
    "https://development.application.micaelpires.com/api/sign-in/complete", // no label (exact addresses are registered as such)
    "https://.development.application.micaelpires.com/api/sign-in/complete", // an empty label
    "https://a..b.development.application.micaelpires.com/api/sign-in/complete", // an empty label inside
    "https://index.development.application.micaelpires.com/api/sign-in/complete", // never index
    "https://-x.development.application.micaelpires.com/api/sign-in/complete", // a label starting with a hyphen
    "https://x-.development.application.micaelpires.com/api/sign-in/complete", // a label ending with a hyphen
    "https://x_y.development.application.micaelpires.com/api/sign-in/complete", // not a DNS label
    "https://Feature.development.application.micaelpires.com/api/sign-in/complete", // uppercase
    "https://FEATURE.DEVELOPMENT.APPLICATION.MICAELPIRES.COM/api/sign-in/complete", // uppercase
    "https://x.development.application.micaelpires.com.evil.com/api/sign-in/complete", // another domain
    "https://x.development.evil.com/api/sign-in/complete", // another domain
    "https://x.development.account.micaelpires.com/api/sign-in/complete", // another host of the domain
    "https://x.development.x.application.micaelpires.com/api/sign-in/complete", // a deeper host
    "https://x.development.micaelpires.com/api/sign-in/complete", // a shallower host
    "http://x.development.application.micaelpires.com/api/sign-in/complete", // http
    "https://x.development.application.micaelpires.com/api/sign-in/complete#x", // a fragment
    "https://x.development.application.micaelpires.com/api/sign-in/complete?next=https://evil.com", // a query
    "https://x.development.application.micaelpires.com/api/sign-in/complete/", // another path
    "https://x.development.application.micaelpires.com/api/sign-in/COMPLETE", // another path
    "https://x.development.application.micaelpires.com/api/sign-in/x/../complete", // not in its normal form
    "https://x.development.application.micaelpires.com:443/api/sign-in/complete", // not in its normal form
    "https://x.development.application.micaelpires.com:8443/api/sign-in/complete", // a port
    "https://user:password@x.development.application.micaelpires.com/api/sign-in/complete", // credentials
    "https://evil.com/?x=.development.application.micaelpires.com/api/sign-in/complete", // a query smuggling the host
    "https://evil.com#.development.application.micaelpires.com/api/sign-in/complete", // a fragment smuggling the host
    "https://x.development.application.micaelpires.com\\@evil.com/api/sign-in/complete", // a backslash
    `https://${"a".repeat(2000)}.development.application.micaelpires.com/api/sign-in/complete`, // too long
    "nothing",
  ])
    expect(matches(refused), refused).toBe(false);
});

test("an address never matches what isn't a pattern", () => {
  const exact = "https://development.application.micaelpires.com/api/sign-in/complete";
  expect(matchesReturnAddressPattern(exact, exact)).toBe(false);
  expect(
    matchesReturnAddressPattern(PATTERN, "https://*.development.application.micaelpires.com/api/sign-in/complete"),
  ).toBe(false);
});
