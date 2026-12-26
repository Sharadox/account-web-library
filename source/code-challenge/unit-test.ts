import { expect, test } from "vitest";
import { codeChallenge, verifiesChallenge } from "@sharadox/account-web-library/code-challenge";

// RFC 7636, appendix B.
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

test("makes the challenge of RFC 7636's example", () => {
  expect(codeChallenge(VERIFIER)).toBe(CHALLENGE);
});

test("accepts only the verifier behind the challenge", () => {
  expect(verifiesChallenge(VERIFIER, CHALLENGE)).toBe(true);
  expect(verifiesChallenge(`${VERIFIER}a`, CHALLENGE)).toBe(false);
  expect(verifiesChallenge(VERIFIER, "short")).toBe(false);
});

test("refuses verifiers outside the standard, even when their hash matches", () => {
  for (const verifier of ["", "a".repeat(42), "a".repeat(129), `${"a".repeat(43)}!`])
    expect(verifiesChallenge(verifier, codeChallenge(verifier))).toBe(false);
  for (const verifier of ["a".repeat(43), "a".repeat(128)])
    expect(verifiesChallenge(verifier, codeChallenge(verifier))).toBe(true);
});
