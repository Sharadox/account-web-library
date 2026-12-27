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
          type: "email",
          hint: "a•••@g•••.com",
          required: true,
          proven: false,
          sentAt,
          expiresAt: new Date("2026-12-06T10:10:00.000Z"),
          resendAt: new Date("2026-12-06T10:01:00.000Z"),
        },
        { reference: "r2", type: "authenticator-application", hint: "", required: true, proven: true },
      ],
    }),
  ).toEqual({
    ticket: "sealed",
    step: "methods",
    rule: "all",
    methods: [
      {
        reference: "r1",
        type: "email",
        hint: "a•••@g•••.com",
        required: true,
        proven: false,
        expiresAt: "2026-12-06T10:10:00.000Z",
        resendAt: "2026-12-06T10:01:00.000Z",
      },
      { reference: "r2", type: "authenticator-application", hint: "", required: true, proven: true },
    ],
  });
});

test("a passkey method, and the passkey sign-in's options, go to the browser as they are", () => {
  const passkeyOptions = {
    challenge: "c",
    rpId: "example.com",
    allowCredentials: [],
    userVerification: "required" as const,
  };
  const view = {
    ticket: "sealed",
    step: "methods" as const,
    rule: "all" as const,
    methods: [{ reference: "r1", type: "passkey" as const, hint: "", required: true, proven: false }],
    passkeyOptions,
  };
  expect(authenticationScreenView(view)).toEqual(view);
});
