import { expect, test } from "vitest";
import { productOrigins } from "@sharadox/account-web-library/product-origins";

const PRODUCTS = ["calendar", "credentials"];

test("the domain's products on the same branch as the account site, never another branch's", () => {
  expect(productOrigins("https://account.sharadox.com", PRODUCTS)).toEqual([
    "https://calendar.sharadox.com",
    "https://credentials.sharadox.com",
  ]);
  expect(productOrigins("https://development.account.sharadox.com/en", PRODUCTS)).toEqual([
    "https://development.calendar.sharadox.com",
    "https://development.credentials.sharadox.com",
  ]);
  expect(productOrigins("https://passkey-sign-in.development.account.sharadox.com", PRODUCTS)).toEqual([
    "https://passkey-sign-in.development.calendar.sharadox.com",
    "https://passkey-sign-in.development.credentials.sharadox.com",
  ]);
  // Production never trusts a preview.
  const production = productOrigins("https://account.sharadox.com", PRODUCTS);
  expect(production.some((origin) => origin.includes("development"))).toBe(false);
});

test("a port stays; a host that isn't an account site, or a product name that isn't one label, is refused", () => {
  expect(productOrigins("http://account.example.test:3300", ["calendar"])).toEqual([
    "http://calendar.example.test:3300",
  ]);
  expect(() => productOrigins("https://sharadox.com", PRODUCTS)).toThrow(/account site/);
  expect(() => productOrigins("http://localhost:3300", PRODUCTS)).toThrow(/account site/);
  expect(() => productOrigins("https://account.sharadox.com", ["*"])).toThrow(/product/);
  expect(() => productOrigins("https://account.sharadox.com", ["a.b"])).toThrow(/product/);
});
