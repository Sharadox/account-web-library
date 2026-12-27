import { expect, test } from "vitest";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import { blindIndex } from "@sharadox/field-encryption-web-library/blind-index";
import {
  IDENTIFIER_VALUE_COLUMN,
  decryptIdentifierValue,
  encryptIdentifierValue,
  identifierValueIndex,
} from "@sharadox/account-web-library/identifier-value-field";

const keyring = createTestFieldKeyring();

test("an Identifier is encrypted as written, with a blind index that ignores case", async () => {
  expect(IDENTIFIER_VALUE_COLUMN).toBe("account.identifier.value");
  const written = await encryptIdentifierValue(keyring, "Luis-Pires");
  expect(Object.keys(written).sort()).toEqual(["value_ciphertext", "value_index"]);
  expect(written.value_ciphertext).not.toContain("Luis");
  expect(await decryptIdentifierValue(keyring, written.value_ciphertext)).toBe("Luis-Pires");
  expect(written.value_index).toBe(await identifierValueIndex(keyring, "luis-pires"));
  expect(written.value_index).toBe(await identifierValueIndex(keyring, "LUIS-PIRES"));
  expect(written.value_index).toBe(
    await blindIndex(keyring, { column: IDENTIFIER_VALUE_COLUMN, value: "luis-pires", normalize: "lowercase" }),
  );
  expect(written.value_index).not.toBe(await identifierValueIndex(keyring, "luis-pire"));
});

test("the rule the database checked before is still enforced: 1 to 50 letters or digits, single - _ . between", async () => {
  expect(
    await decryptIdentifierValue(keyring, (await encryptIdentifierValue(keyring, "a".repeat(50))).value_ciphertext),
  ).toBe("a".repeat(50));
  for (const value of ["", "a".repeat(51), "a--b", "-a", "a b", "ação"])
    await expect(encryptIdentifierValue(keyring, value)).rejects.toThrow(
      "account.identifier.value: 1 to 50 letters or digits, with single - _ or . between them",
    );
});
