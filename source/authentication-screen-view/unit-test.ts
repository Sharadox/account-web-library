import { expect, test } from "vitest";
import { authenticationScreenView } from "@sharadox/account-web-library/authentication-screen-view";

test("the view for the browser: its dates as ISO strings, nothing else changed", () => {
  const sentAt = new Date("2026-12-06T10:00:00.000Z");
  expect(
    authenticationScreenView({
      ticket: "sealed",
      step: "methods",
      rule: "all",
      methods: [
        {
          reference: "r1",
          kind: "email",
          hint: "a•••@g•••.com",
          required: true,
          proven: false,
          sentAt,
          expiresAt: new Date("2026-12-06T10:10:00.000Z"),
          resendAt: new Date("2026-12-06T10:01:00.000Z"),
        },
        { reference: "r2", kind: "authenticator-application", hint: "", required: true, proven: true },
      ],
    }),
  ).toEqual({
    ticket: "sealed",
    step: "methods",
    rule: "all",
    methods: [
      {
        reference: "r1",
        kind: "email",
        hint: "a•••@g•••.com",
        required: true,
        proven: false,
        expiresAt: "2026-12-06T10:10:00.000Z",
        resendAt: "2026-12-06T10:01:00.000Z",
      },
      { reference: "r2", kind: "authenticator-application", hint: "", required: true, proven: true },
    ],
  });
});
