import { expect, test } from "vitest";
import { SIGN_IN_TEMPORARY_DAYS, signInExpiry } from "@sharadox/account-web-library/sign-in-expiry";

test("a Sign In's Access never expires, unless asked to be deleted after 30 days", () => {
  expect(SIGN_IN_TEMPORARY_DAYS).toBe(30);
  expect(signInExpiry({ deleteAfterThirtyDays: false, now: 1_000 })).toBeNull();
  expect(signInExpiry({ deleteAfterThirtyDays: true, now: 1_000 })).toEqual(new Date(1_000 + 30 * 86_400_000));
});
