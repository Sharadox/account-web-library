import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { completePasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete";
import { startPasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-start";
import type {
  TestPasskey,
  TestPasskeyAlgorithm,
  TestPasskeyOptions,
} from "@sharadox/account-web-library/test-passkey/type";

type Cbor = number | string | Uint8Array | Map<number | string, Cbor>;

/** The CBOR (RFC 8949) of the few kinds an attestation needs: integers, text, bytes and maps. */
export function encodeCbor(value: Cbor): Uint8Array {
  const head = (major: number, length: number): number[] => {
    if (length < 24) return [(major << 5) | length];
    if (length < 256) return [(major << 5) | 24, length];
    return [(major << 5) | 25, length >> 8, length & 255];
  };
  if (typeof value === "number") return new Uint8Array(value < 0 ? head(1, -1 - value) : head(0, value));
  if (typeof value === "string") {
    const bytes = new TextEncoder().encode(value);
    return new Uint8Array([...head(3, bytes.length), ...bytes]);
  }
  if (value instanceof Uint8Array) return new Uint8Array([...head(2, value.length), ...value]);
  const parts = [...value].flatMap(([key, item]) => [...encodeCbor(key), ...encodeCbor(item)]);
  return new Uint8Array([...head(5, value.size), ...parts]);
}

const base64Url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const sha256 = (bytes: Uint8Array) => new Uint8Array(createHash("sha256").update(bytes).digest());

/** The COSE algorithm identifier of each post-quantum test algorithm (RFC 9881's ML-DSA, a COSE AKP key). */
const ML_DSA = { "ml-dsa-44": -48, "ml-dsa-65": -49, "ml-dsa-87": -50 } as const;

/** A fresh key pair of the algorithm and its COSE public key. */
function createTestKey(algorithm: TestPasskeyAlgorithm) {
  if (algorithm === "es256") {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwk = publicKey.export({ format: "jwk" });
    const coseKey = new Map<number, Cbor>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, new Uint8Array(Buffer.from(jwk.x!, "base64url"))],
      [-3, new Uint8Array(Buffer.from(jwk.y!, "base64url"))],
    ]);
    return { coseKey, sign: (data: Uint8Array) => sign("sha256", data, privateKey) };
  }
  const { privateKey, publicKey } = generateKeyPairSync(algorithm as "ml-dsa-44");
  // An ML-DSA JWK (kty AKP) carries its public key as `pub`.
  const { pub } = publicKey.export({ format: "jwk" }) as { pub: string };
  const coseKey = new Map<number, Cbor>([
    [1, 7],
    [3, ML_DSA[algorithm]],
    [-1, new Uint8Array(Buffer.from(pub, "base64url"))],
  ]);
  return { coseKey, sign: (data: Uint8Array) => sign(null, data, privateKey) };
}

/**
 * A software WebAuthn authenticator for tests: a fresh credential (P-256, ES256, by default; ML-DSA-44, -65 or -87
 * when asked) whose registration (attestation `none`) and assertions are built byte for byte as the specification
 * says, so the server's verification runs for real. Its options make the answers wrong in one way at a time (origin,
 * relying party, user verification, counter).
 *
 * @example
 * const passkey = createTestPasskey("ml-dsa-44");
 * const response = passkey.register(options.challenge, { prf: { enabled: true } });
 */
export function createTestPasskey(algorithm: TestPasskeyAlgorithm = "es256"): TestPasskey {
  const key = createTestKey(algorithm);
  const coseKey = encodeCbor(key.coseKey);
  const credential = new Uint8Array(randomBytes(32));
  const credentialIdentifier = base64Url(credential);
  let counter = 0;

  const authenticatorData = (options: TestPasskeyOptions, attested: boolean) => {
    const flags = 0x01 | (options.userVerified === false ? 0 : 0x04) | (attested ? 0x40 : 0);
    const count = options.signCount ?? counter;
    const parts = [
      ...sha256(new TextEncoder().encode(options.relyingPartyIdentifier ?? "example.com")),
      flags,
      (count >>> 24) & 255,
      (count >>> 16) & 255,
      (count >>> 8) & 255,
      count & 255,
    ];
    if (attested)
      parts.push(...new Uint8Array(16), credential.length >> 8, credential.length & 255, ...credential, ...coseKey);
    return new Uint8Array(parts);
  };
  const clientData = (type: string, challenge: string, options: TestPasskeyOptions) =>
    new TextEncoder().encode(
      JSON.stringify({ type, challenge, origin: options.origin ?? "https://example.com", crossOrigin: false }),
    );
  const extensions = (options: TestPasskeyOptions) => (options.prf ? { prf: options.prf } : {});

  return {
    credentialIdentifier,
    register(challenge, options = {}) {
      const attestationObject = encodeCbor(
        new Map<string, Cbor>([
          ["fmt", "none"],
          ["attStmt", new Map()],
          ["authData", authenticatorData(options, true)],
        ]),
      );
      return {
        id: credentialIdentifier,
        rawId: credentialIdentifier,
        type: "public-key",
        response: {
          clientDataJSON: base64Url(clientData("webauthn.create", challenge, options)),
          attestationObject: base64Url(attestationObject),
          ...(options.transports ? { transports: options.transports as never } : {}),
        },
        clientExtensionResults: extensions(options),
      };
    },
    authenticate(challenge, options = {}) {
      counter += 1;
      const data = authenticatorData(options, false);
      const client = clientData("webauthn.get", challenge, options);
      const signature = key.sign(new Uint8Array([...data, ...sha256(client)]));
      return {
        id: credentialIdentifier,
        rawId: credentialIdentifier,
        type: "public-key",
        response: {
          clientDataJSON: base64Url(client),
          authenticatorData: base64Url(data),
          signature: base64Url(new Uint8Array(signature)),
        },
        clientExtensionResults: extensions(options),
      };
    },
  };
}

/** The relying party of the test passkeys: `example.com`, answered from `https://example.com`. */
export const TEST_RELYING_PARTY = { identifier: "example.com", name: "Example", origins: ["https://example.com"] };

/**
 * Registers a new test passkey for an account through the real registration (with PRF unless `prf: false`, of the
 * `algorithm` asked, ES256 by default; the other options shape its answer), and gives what the registration gave, with the passkey to sign in with. Throws with the
 * reason when the registration refuses.
 *
 * @example
 * const { passkeyId, passkey } = await registerTestPasskey(server, accountId);
 */
export async function registerTestPasskey(
  server: AccountServer,
  accountId: string,
  {
    prf = true,
    algorithm = "es256",
    ...options
  }: Omit<TestPasskeyOptions, "prf"> & { prf?: boolean; algorithm?: TestPasskeyAlgorithm } = {},
): Promise<{ authenticationMethodId: string; passkeyId: string; passkey: TestPasskey }> {
  const passkey = createTestPasskey(algorithm);
  const relyingParty = TEST_RELYING_PARTY;
  const { challenge } = await startPasskeyRegistration(server, { accountId, relyingParty });
  const added = await completePasskeyRegistration(server, {
    accountId,
    relyingParty,
    response: passkey.register(challenge, { ...options, ...(prf ? { prf: { enabled: true } } : {}) }),
  });
  if (!added.added) throw new Error(`test passkey not registered: ${added.reason}`);
  return { authenticationMethodId: added.authenticationMethodId, passkeyId: added.passkeyId, passkey };
}
