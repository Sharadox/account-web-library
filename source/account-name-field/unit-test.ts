import { expect, test } from "vitest";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import {
  ACCOUNT_NAME_COLUMN,
  decryptAccountName,
  encryptAccountName,
} from "@sharadox/account-web-library/account-name-field";

const keyring = createTestFieldKeyring();

test("a Name is encrypted in its own column and opens back as written", async () => {
  expect(ACCOUNT_NAME_COLUMN).toBe("account.account.name");
  const ciphertext = await encryptAccountName(keyring, "Luís Pires 😀");
  expect(ciphertext).not.toContain("Luís");
  expect(await decryptAccountName(keyring, ciphertext)).toBe("Luís Pires 😀");
  expect(await decryptField(keyring, { column: ACCOUNT_NAME_COLUMN, ciphertext })).toBe("Luís Pires 😀");
  await expect(decryptField(keyring, { column: "account.identifier.value", ciphertext })).rejects.toMatchObject({
    code: "authentication",
  });
});

test("the rule the database checked before is still enforced: 1 to 50 characters, trimmed, no control characters", async () => {
  expect(await decryptAccountName(keyring, await encryptAccountName(keyring, "😀".repeat(50)))).toBe("😀".repeat(50));
  for (const name of ["", "a".repeat(51), " Ana", "Ana ", "Ana\nPires", "Ana\u0000", "Ana\u0085"])
    await expect(encryptAccountName(keyring, name)).rejects.toThrow(
      "account.account.name: 1 to 50 characters, trimmed, without control characters",
    );
});
