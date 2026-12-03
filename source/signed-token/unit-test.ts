import { createHmac, generateKeyPairSync, verify } from "node:crypto";
import { expect, test } from "vitest";
import { createSignedToken, readSignedToken } from "@sharadox/account-web-library/signed-token";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = publicKey.export({ format: "jwk" }) as JsonWebKey;
const other = generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "jwk" }) as JsonWebKey;
const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = () => createSignedToken({ sub: "a" }, { privateKey, keyId: "k", type: "JWT" });

// RFC 7515, appendix A.3.
const RFC_KEY = {
  kty: "EC",
  crv: "P-256",
  x: "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU",
  y: "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0",
};
const RFC_TOKEN =
  "eyJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJqb2UiLA0KICJleHAiOjEzMDA4MTkzODAsDQogImh0dHA6Ly9leGFtcGxlLmNvbS9pc19yb290Ijp0cnVlfQ.DtEhU3ljbEg8L38VWAfUAqOyKAM6-Xx-F4GawxaepmXFCgfTjDxw5djxLa8ISlSApmWQxfKTUJqPP3-Kg6NU1Q";

test("reads the ES256 example of RFC 7515", () => {
  expect(readSignedToken(RFC_TOKEN, () => RFC_KEY)?.claims).toEqual({
    iss: "joe",
    exp: 1300819380,
    "http://example.com/is_root": true,
  });
});

test("signs with ES256, naming the key and the type", () => {
  const [header, body, signature] = token().split(".") as [string, string, string];
  expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "ES256", typ: "JWT", kid: "k" });
  expect(
    verify(
      "sha256",
      Buffer.from(`${header}.${body}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
  ).toBe(true);
});

test("finds the key by its id, and reads what it signed", () => {
  const asked: (string | undefined)[] = [];
  const read = readSignedToken(token(), (keyId) => {
    asked.push(keyId);
    return jwk;
  });
  expect(asked).toEqual(["k"]);
  expect(read).toEqual({ header: { alg: "ES256", typ: "JWT", kid: "k" }, claims: { sub: "a" } });
});

test("refuses another key, an unknown one, or one that isn't P-256", () => {
  expect(readSignedToken(token(), () => other)).toBeUndefined();
  expect(readSignedToken(token(), () => undefined)).toBeUndefined();
  expect(readSignedToken(token(), () => ({ kty: "EC", crv: "P-384" }))).toBeUndefined();
  expect(readSignedToken(token(), () => ({ kty: "EC", crv: "P-256", x: "no", y: "no" }))).toBeUndefined();
});

test("refuses anything changed or malformed", () => {
  const [header, body, signature] = token().split(".") as [string, string, string];
  for (const bad of [
    "",
    "a.b",
    `${header}.${body}`,
    `${header}.${body}.${signature}.x`,
    `${header}.${part({ sub: "b" })}.${signature}`,
    `${header}.${body}.AAAA`,
    `!!.${body}.${signature}`,
    `AAAA.${body}.${signature}`,
    `${part("text")}.${body}.${signature}`,
    `${part(null)}.${body}.${signature}`,
    `${header}.${body}.${signature}=`,
  ])
    expect(readSignedToken(bad, () => jwk)).toBeUndefined();
});

test("refuses no algorithm, and an HMAC made with the public key", () => {
  const body = part({ sub: "a" });
  const none = part({ alg: "none" });
  expect(readSignedToken(`${none}.${body}.`, () => jwk)).toBeUndefined();
  const header = part({ alg: "HS256" });
  const mac = createHmac("sha256", JSON.stringify(jwk)).update(`${header}.${body}`).digest("base64url");
  expect(readSignedToken(`${header}.${body}.${mac}`, () => jwk)).toBeUndefined();
});

test("refuses headers that must be understood (crit)", () => {
  const critical = createSignedToken({ sub: "a" }, { privateKey, keyId: "k", type: "JWT", header: { crit: ["x"] } });
  expect(readSignedToken(critical, () => jwk)).toBeUndefined();
});

test("refuses a signed body that isn't an object", () => {
  const list = createSignedToken([] as unknown as Record<string, unknown>, { privateKey, keyId: "k", type: "JWT" });
  expect(readSignedToken(list, () => jwk)).toBeUndefined();
});
