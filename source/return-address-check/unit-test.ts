import { expect, test } from "vitest";
import { isReturnAddress } from "@sharadox/account-web-library/return-address-check";

test("absolute https, or http on this computer; no fragment, no credentials, not too long", () => {
  expect(isReturnAddress("https://shop.example.com/back")).toBe(true);
  expect(isReturnAddress("http://localhost:3000/back")).toBe(true);
  expect(isReturnAddress("http://[::1]/back")).toBe(true);
  expect(isReturnAddress("http://shop.example.com/back")).toBe(false);
  expect(isReturnAddress("https://shop.example.com/back#here")).toBe(false);
  expect(isReturnAddress("https://ana:secret@shop.example.com/")).toBe(false);
  expect(isReturnAddress("/back")).toBe(false);
  expect(isReturnAddress(`https://shop.example.com/${"a".repeat(2_000)}`)).toBe(false);
});
