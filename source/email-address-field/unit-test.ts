import { expect, test } from "vitest";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import {
  EMAIL_ADDRESS_COLUMN,
  decryptEmailAddress,
  emailAddressIndex,
  encryptEmailAddress,
} from "@sharadox/account-web-library/email-address-field";

const keyring = createTestFieldKeyring();

test("an Email is encrypted, with a blind index to find it by", async () => {
  expect(EMAIL_ADDRESS_COLUMN).toBe("account.email.address");
  const written = await encryptEmailAddress(keyring, "ana@example.com");
  expect(Object.keys(written).sort()).toEqual(["address_ciphertext", "address_index"]);
  expect(written.address_ciphertext).not.toContain("ana");
  expect(await decryptEmailAddress(keyring, written.address_ciphertext)).toBe("ana@example.com");
  expect(written.address_index).toBe(await emailAddressIndex(keyring, "ana@example.com"));
  expect(written.address_index).toBe(await emailAddressIndex(keyring, " Ana@Example.com "));
  expect(written.address_index).not.toBe(await emailAddressIndex(keyring, "bea@example.com"));
});

test("the rule the database checked before is still enforced: 3 to 320 characters, lowercase, trimmed, one @", async () => {
  const longest = `${"a".repeat(308)}@example.com`;
  expect(await decryptEmailAddress(keyring, (await encryptEmailAddress(keyring, longest)).address_ciphertext)).toBe(
    longest,
  );
  for (const address of [
    "a@",
    "@b",
    "ab",
    "Ana@example.com",
    " ana@example.com",
    "a b@example.com",
    "a@b@c",
    `${longest}m`,
  ])
    await expect(encryptEmailAddress(keyring, address)).rejects.toThrow(
      "account.email.address: 3 to 320 characters, lowercase and trimmed, with one @ and no spaces",
    );
});
