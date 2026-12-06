import { expect, test } from "vitest";
import { readApplicationCredential } from "@sharadox/account-web-library/application-credential";

const basic = (text: string) => `Basic ${Buffer.from(text).toString("base64")}`;

test("from HTTP Basic (form-encoded parts) or the form's client_id and client_secret", () => {
  expect(
    readApplicationCredential(new Headers({ authorization: basic("shop:se%3Acret") }), new URLSearchParams()),
  ).toEqual({
    applicationIdentifier: "shop",
    applicationSecret: "se:cret",
  });
  expect(
    readApplicationCredential(new Headers(), new URLSearchParams({ client_id: "shop", client_secret: "s" })),
  ).toEqual({
    applicationIdentifier: "shop",
    applicationSecret: "s",
  });
  expect(readApplicationCredential(new Headers(), new URLSearchParams({ client_id: "shop" }))).toEqual({
    applicationIdentifier: "shop",
  });
});

test("nothing for a missing or malformed credential", () => {
  expect(readApplicationCredential(new Headers(), new URLSearchParams())).toBeUndefined();
  expect(
    readApplicationCredential(new Headers({ authorization: basic("no-colon") }), new URLSearchParams()),
  ).toBeUndefined();
  expect(
    readApplicationCredential(new Headers({ authorization: "Bearer x" }), new URLSearchParams({ client_id: "shop" })),
  ).toEqual({
    applicationIdentifier: "shop",
  });
  expect(
    readApplicationCredential(new Headers({ authorization: basic("%E0%A4%A:x") }), new URLSearchParams()),
  ).toBeUndefined();
});
