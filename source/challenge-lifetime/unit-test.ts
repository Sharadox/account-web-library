import { expect, test } from "vitest";
import {
  CHALLENGE_LIFETIME_SECONDS,
  CHALLENGE_RENEWAL_SECONDS,
} from "@sharadox/account-web-library/challenge-lifetime";

test("a challenge lasts 5 minutes; the page replaces a prepared one after 4, before it can run out", () => {
  expect([CHALLENGE_LIFETIME_SECONDS, CHALLENGE_RENEWAL_SECONDS]).toEqual([300, 240]);
});
