import { expect, test } from "vitest";
import { passkeyRelyingParty } from "@sharadox/account-web-library/passkey-relying-party";

test("every product of a domain, on every branch, shares the domain's passkeys: the relying party is the domain", () => {
  for (const address of [
    "https://sharadox.com",
    "https://account.sharadox.com",
    "https://calendar.sharadox.com/en",
    "https://development.credentials.sharadox.com",
    "https://passkey-sign-in.development.account.sharadox.com",
  ])
    expect(passkeyRelyingParty({ address, name: "Sharadox" }).identifier).toBe("sharadox.com");
  expect(passkeyRelyingParty({ address: "https://development.calendar.sharadox.com/en/x", name: "Sharadox" })).toEqual({
    identifier: "sharadox.com",
    name: "Sharadox",
    origins: ["https://development.calendar.sharadox.com"],
  });
});

test("its origins: the site's own, and any other given; local development stays on its host", () => {
  expect(
    passkeyRelyingParty({
      address: "https://account.luispiresdecor.com",
      name: "Luis Pires Decor",
      origins: ["https://application.luispiresdecor.com", "https://account.luispiresdecor.com"],
    }),
  ).toEqual({
    identifier: "luispiresdecor.com",
    name: "Luis Pires Decor",
    origins: ["https://account.luispiresdecor.com", "https://application.luispiresdecor.com"],
  });
  expect(passkeyRelyingParty({ address: "http://localhost:3300", name: "Local" })).toEqual({
    identifier: "localhost",
    name: "Local",
    origins: ["http://localhost:3300"],
  });
  expect(passkeyRelyingParty({ address: "http://127.0.0.1:3300", name: "Local" }).identifier).toBe("127.0.0.1");
});
