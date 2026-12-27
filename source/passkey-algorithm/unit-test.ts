import { expect, test } from "vitest";
import { PASSKEY_ALGORITHM, passkeyAlgorithms } from "@sharadox/account-web-library/passkey-algorithm";

test("offers post-quantum ML-DSA first, then EdDSA, ES256, ES384 and RS256, by their COSE identifiers", () => {
  expect(PASSKEY_ALGORITHM).toEqual({
    mlDsa44: -48,
    mlDsa65: -49,
    mlDsa87: -50,
    edDsa: -8,
    es256: -7,
    es384: -35,
    rs256: -257,
  });
  expect(passkeyAlgorithms(true)).toEqual([-48, -49, -50, -8, -7, -35, -257]);
});

test("leaves ML-DSA out where the runtime can't verify it, and finds out by itself", () => {
  expect(passkeyAlgorithms(false)).toEqual([-8, -7, -35, -257]);
  // Node 24.7 and later verify ML-DSA through WebCrypto.
  expect(passkeyAlgorithms()).toEqual(passkeyAlgorithms(true));
});
