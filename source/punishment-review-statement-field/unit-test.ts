import { expect, test } from "vitest";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import {
  PUNISHMENT_REVIEW_STATEMENT_COLUMN,
  decryptPunishmentReviewStatement,
  encryptPunishmentReviewStatement,
} from "@sharadox/account-web-library/punishment-review-statement-field";

const keyring = createTestFieldKeyring();

test("a Punishment Review's statement is encrypted and opens back as written", async () => {
  expect(PUNISHMENT_REVIEW_STATEMENT_COLUMN).toBe("account.punishment_review.statement");
  const ciphertext = await encryptPunishmentReviewStatement(keyring, "I was not there.\nPlease look again.");
  expect(ciphertext).not.toContain("there");
  expect(await decryptPunishmentReviewStatement(keyring, ciphertext)).toBe("I was not there.\nPlease look again.");
});

test("the rule the database checked before is still enforced: 1 to 2,000 characters", async () => {
  const longest = "😀".repeat(2000);
  expect(
    await decryptPunishmentReviewStatement(keyring, await encryptPunishmentReviewStatement(keyring, longest)),
  ).toBe(longest);
  for (const statement of ["", "a".repeat(2001)])
    await expect(encryptPunishmentReviewStatement(keyring, statement)).rejects.toThrow(
      "account.punishment_review.statement: 1 to 2,000 characters",
    );
});
