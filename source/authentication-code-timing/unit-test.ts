import { expect, test } from "vitest";
import {
  AUTHENTICATION_CODE_ATTEMPTS,
  AUTHENTICATION_CODE_LIFETIME_SECONDS,
  AUTHENTICATION_CODE_RESEND_SECONDS,
} from "@sharadox/account-web-library/authentication-code-timing";

test("codes last 10 minutes, can be sent again after a minute, and allow 5 attempts", () => {
  expect([
    AUTHENTICATION_CODE_LIFETIME_SECONDS,
    AUTHENTICATION_CODE_RESEND_SECONDS,
    AUTHENTICATION_CODE_ATTEMPTS,
  ]).toEqual([600, 60, 5]);
});
