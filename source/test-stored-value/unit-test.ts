import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { encryptPunishmentReviewStatement } from "@sharadox/account-web-library/punishment-review-statement-field";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { TEST_FIELD_KEYRING, createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import {
  readTestEmails,
  readTestIdentifiers,
  readTestNames,
  readTestStatements,
} from "@sharadox/account-web-library/test-stored-value";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
});
afterEach(() => memory.close());

test("reads every stored value of a column, opened with the test keyring, sorted", async () => {
  const bea = await createTestAccount(memory.database, "Bea");
  await createTestAccount(memory.database, "Ana");
  const applicationId = await createTestApplication(memory.database, bea.accountId, "shop");
  const rule = await createTestRule(memory.database, { applicationId, identifier: "spam" });
  const issued = await issueTestPunishment(memory.database, { rule, identifierIds: [bea.identifierId] });
  for (const statement of ["Two.", "One."])
    await memory.database
      .insertInto("punishment_review")
      .values({
        issued_punishment_id: issued,
        statement_ciphertext: await encryptPunishmentReviewStatement(TEST_FIELD_KEYRING, statement),
      })
      .execute();
  expect(await readTestNames(memory.database)).toEqual(["Ana", "Bea"]);
  expect(await readTestIdentifiers(memory.database)).toEqual(["Ana", "Bea"]);
  expect(await readTestEmails(memory.database)).toEqual(["ana@example.com", "bea@example.com"]);
  expect(await readTestStatements(memory.database)).toEqual(["One.", "Two."]);
});

test("opens with the keyring given, and fails with any other", async () => {
  const keyring = createTestFieldKeyring();
  const other = { ...keyring, encryptionKey: () => Promise.reject(new Error("another keyring")) };
  await createTestAccount(memory.database, "Ana", { keyring });
  expect(await readTestNames(memory.database, keyring)).toEqual(["Ana"]);
  expect(await readTestIdentifiers(memory.database, keyring)).toEqual(["Ana"]);
  expect(await readTestEmails(memory.database, keyring)).toEqual(["ana@example.com"]);
  await expect(readTestNames(memory.database, other)).rejects.toThrow("another keyring");
  expect(await readTestStatements(memory.database, keyring)).toEqual([]);
});
