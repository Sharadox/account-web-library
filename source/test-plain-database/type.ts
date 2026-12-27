import type {
  AccountServerDatabase,
  AccountTable,
  EmailTable,
  IdentifierTable,
  PunishmentReviewTable,
} from "@sharadox/account-web-library/account-database/type";
import type { TestAccount } from "@sharadox/account-web-library/test-account/type";

/** The account server database as it was before `0020-field-encryption`: the four personal columns in plain text. */
export type PlainAccountServerDatabase = Omit<
  AccountServerDatabase,
  "account" | "identifier" | "email" | "punishment_review"
> & {
  account: Omit<AccountTable, "name_ciphertext"> & { name: string };
  identifier: Omit<IdentifierTable, "value_ciphertext" | "value_index"> & { value: string };
  email: Omit<EmailTable, "address_ciphertext" | "address_index"> & { address: string };
  punishment_review: Omit<PunishmentReviewTable, "statement_ciphertext"> & { statement: string };
};

/** A plain test account's rows. */
export type PlainTestAccount = TestAccount;
