import { expect, test } from "vitest";
import {
  AUTHENTICATION_RESPONSE_SHAPE,
  REGISTRATION_RESPONSE_SHAPE,
  readClientChallenge,
} from "@sharadox/account-web-library/passkey-response-shape";
import { createTestPasskey } from "@sharadox/account-web-library/test-passkey";

const passkey = createTestPasskey();

test("a registration answer keeps its known parts and drops anything else", () => {
  const response = passkey.register("challenge", { prf: { enabled: true }, transports: ["internal"] });
  const parsed = REGISTRATION_RESPONSE_SHAPE.parse({ ...response, extra: "dropped" });
  expect(parsed).toEqual(response);
  expect(REGISTRATION_RESPONSE_SHAPE.safeParse({ ...response, type: "password" }).success).toBe(false);
  expect(REGISTRATION_RESPONSE_SHAPE.safeParse({ ...response, id: "not base64url!" }).success).toBe(false);
  expect(REGISTRATION_RESPONSE_SHAPE.safeParse({ ...response, id: "A".repeat(1400) }).success).toBe(false);
  expect(
    REGISTRATION_RESPONSE_SHAPE.safeParse({
      ...response,
      response: { ...response.response, transports: ["x".repeat(40)] },
    }).success,
  ).toBe(false);
});

test("an answer carrying a PRF output is refused: it must never reach the server", () => {
  const leak = { prf: { results: { first: "c2VjcmV0" } } };
  expect(REGISTRATION_RESPONSE_SHAPE.safeParse(passkey.register("challenge", leak)).success).toBe(false);
  expect(AUTHENTICATION_RESPONSE_SHAPE.safeParse(passkey.authenticate("challenge", leak)).success).toBe(false);
  expect(AUTHENTICATION_RESPONSE_SHAPE.safeParse(passkey.authenticate("challenge", { prf: {} })).success).toBe(true);
});

test("an assertion needs its client data, authenticator data and signature; the user handle may come", () => {
  const response = passkey.authenticate("challenge");
  expect(AUTHENTICATION_RESPONSE_SHAPE.parse(response)).toEqual(response);
  const withHandle = { ...response, response: { ...response.response, userHandle: "aGFuZGxl" } };
  expect(AUTHENTICATION_RESPONSE_SHAPE.parse(withHandle)).toEqual(withHandle);
  const unsigned = { ...response.response, signature: undefined };
  expect(AUTHENTICATION_RESPONSE_SHAPE.safeParse({ ...response, response: unsigned }).success).toBe(false);
});

test("reads the challenge the client signed from its client data, or nothing", () => {
  expect(readClientChallenge(passkey.authenticate("the-challenge").response.clientDataJSON)).toBe("the-challenge");
  const encode = (text: string) => Buffer.from(text).toString("base64url");
  expect(readClientChallenge(encode("not json"))).toBeUndefined();
  expect(readClientChallenge(encode(JSON.stringify({ challenge: 4 })))).toBeUndefined();
  expect(readClientChallenge(encode("null"))).toBeUndefined();
});

test("every size cap admits the largest post-quantum passkey (ML-DSA-87) and refuses an absurd one", () => {
  const bytes = (length: number) => Buffer.alloc(length, 7).toString("base64url");
  const registration = passkey.register("challenge");
  const large = {
    ...registration,
    response: {
      ...registration.response,
      // A packed attestation of an ML-DSA-87 key with a chain of ML-DSA certificates.
      attestationObject: bytes(48_000),
      authenticatorData: bytes(8_000),
      publicKey: bytes(2_592 + 22),
      publicKeyAlgorithm: -50,
    },
  };
  expect(REGISTRATION_RESPONSE_SHAPE.safeParse(large).success).toBe(true);
  for (const [part, length] of [
    ["attestationObject", 64 * 1_024 + 1],
    ["authenticatorData", 64 * 1_024 + 1],
    ["publicKey", 8 * 1_024 + 1],
    ["clientDataJSON", 8 * 1_024 + 1],
  ] as const)
    expect(
      REGISTRATION_RESPONSE_SHAPE.safeParse({ ...large, response: { ...large.response, [part]: bytes(length) } })
        .success,
    ).toBe(false);
  const assertion = passkey.authenticate("challenge");
  const signed = { ...assertion, response: { ...assertion.response, signature: bytes(4_627) } };
  expect(AUTHENTICATION_RESPONSE_SHAPE.safeParse(signed).success).toBe(true);
  expect(
    AUTHENTICATION_RESPONSE_SHAPE.safeParse({
      ...signed,
      response: { ...signed.response, signature: bytes(8 * 1_024) },
    }).success,
  ).toBe(true);
  for (const [part, length] of [
    ["signature", 8 * 1_024 + 1],
    ["authenticatorData", 8 * 1_024 + 1],
    ["clientDataJSON", 8 * 1_024 + 1],
    ["userHandle", 64 + 1],
  ] as const)
    expect(
      AUTHENTICATION_RESPONSE_SHAPE.safeParse({ ...signed, response: { ...signed.response, [part]: bytes(length) } })
        .success,
    ).toBe(false);
});
