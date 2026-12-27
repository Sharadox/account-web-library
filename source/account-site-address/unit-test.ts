import { expect, test } from "vitest";
import { accountSiteAddress } from "@sharadox/account-web-library/account-site-address";

test("the domain's account site on the same branch, from a product's or the main site's origin", () => {
  expect(accountSiteAddress("https://calendar.sharadox.com")).toBe("https://account.sharadox.com");
  expect(accountSiteAddress("https://development.credentials.sharadox.com")).toBe(
    "https://development.account.sharadox.com",
  );
  expect(accountSiteAddress("https://passkey-sign-in.development.calendar.sharadox.com/en")).toBe(
    "https://passkey-sign-in.development.account.sharadox.com",
  );
  expect(accountSiteAddress("https://sharadox.com")).toBe("https://account.sharadox.com");
  expect(accountSiteAddress("https://development.luispiresdecor.com")).toBe(
    "https://development.account.luispiresdecor.com",
  );
  expect(accountSiteAddress("https://account.sharadox.com")).toBe("https://account.sharadox.com");
  expect(accountSiteAddress("https://calendar.example.com:8443")).toBe("https://account.example.com:8443");
  // Local development has no subdomains: the same origin.
  expect(accountSiteAddress("http://localhost:3300")).toBe("http://localhost:3300");
});
