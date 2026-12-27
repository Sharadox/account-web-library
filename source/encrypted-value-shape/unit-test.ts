import { expect, test } from "vitest";
import {
  PUBLIC_KEY_SHAPE,
  PUBLIC_KEY_WRAP_SHAPE,
  RANDOM_KEY_SHAPE,
  SEALED_SHAPE,
} from "@sharadox/account-web-library/encrypted-value-shape";

const key = Buffer.alloc(32, 7).toString("base64url");
const nonce = Buffer.alloc(12, 1).toString("base64url");
const body = Buffer.alloc(48, 2).toString("base64url");
const sealed = `e2e1.recovery.${nonce}.${body}`;

test("a public key or a random key is 32 bytes in base64url without padding", () => {
  for (const shape of [PUBLIC_KEY_SHAPE, RANDOM_KEY_SHAPE]) {
    expect(shape.safeParse(key).success).toBe(true);
    expect(shape.safeParse(`${key}=`).success).toBe(false);
    expect(shape.safeParse(key.slice(1)).success).toBe(false);
    expect(shape.safeParse(Buffer.alloc(32, 255).toString("base64")).success).toBe(false);
    expect(shape.safeParse(42).success).toBe(false);
  }
});

test("a sealed value is e2e1, a key identifier, a 12-byte nonce and a body of at least its tag", () => {
  expect(SEALED_SHAPE.safeParse(sealed).success).toBe(true);
  for (const wrong of [
    `e2e2.recovery.${nonce}.${body}`,
    `e2e1.re_covery.${nonce}.${body}`,
    `e2e1..${nonce}.${body}`,
    `e2e1.recovery.${nonce}x.${body}`,
    `e2e1.recovery.${nonce}.${Buffer.alloc(15).toString("base64url")}`,
    `e2e1.recovery.${nonce}.${body}.more`,
    `e2e1.recovery.${nonce}.${body}+`,
    `e2e1.recovery.${nonce}.${"A".repeat(20_000)}`,
    `fe1.recovery.${nonce}.${body}`,
  ])
    expect(SEALED_SHAPE.safeParse(wrong).success).toBe(false);
});

test("a wrap to a public key is p1, the ephemeral public key, then a sealed value", () => {
  expect(PUBLIC_KEY_WRAP_SHAPE.safeParse(`p1.${key}.e2e1.x25519.${nonce}.${body}`).success).toBe(true);
  expect(PUBLIC_KEY_WRAP_SHAPE.safeParse(`p2.${key}.e2e1.x25519.${nonce}.${body}`).success).toBe(false);
  expect(PUBLIC_KEY_WRAP_SHAPE.safeParse(`p1.${key.slice(2)}.e2e1.x25519.${nonce}.${body}`).success).toBe(false);
  expect(PUBLIC_KEY_WRAP_SHAPE.safeParse(`p1.${key}.${body}`).success).toBe(false);
});
