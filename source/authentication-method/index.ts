import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AuthenticationMethod } from "@sharadox/account-web-library/authentication-method/type";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/**
 * An account's Authentication Methods, oldest first: its Emails (Contacts) and its Authenticator Applications
 * (Devices), each with whether it is Required.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const methods = await listAuthenticationMethods(database, { keyring, accountId });
 */
export async function listAuthenticationMethods(
  database: Kysely<AccountDatabase>,
  {
    keyring,
    accountId,
    type,
    ...page
  }: { keyring: FieldKeyring; accountId: string; type?: AuthenticationMethod["type"] } & PageInput,
): Promise<Page<AuthenticationMethod>> {
  let query = database
    .selectFrom("authentication_method")
    .leftJoin(
      "contact_authentication_method",
      "contact_authentication_method.authentication_method_id",
      "authentication_method.id",
    )
    .leftJoin("account_contact", "account_contact.id", "contact_authentication_method.account_contact_id")
    .leftJoin("email", "email.contact_id", "account_contact.contact_id")
    .leftJoin(
      "required_authentication_method",
      "required_authentication_method.authentication_method_id",
      "authentication_method.id",
    )
    .select((expression) => [
      expression("required_authentication_method.id", "is not", null).$castTo<boolean>().as("required"),
      "authentication_method.id",
      "authentication_method.created_at",
      "email.contact_id",
      "email.address_ciphertext",
    ])
    .where("authentication_method.account_id", "=", accountId);
  if (type !== undefined) query = query.where("email.address_ciphertext", type === "email" ? "is not" : "is", null);
  const { items: rows, nextCursor } = await readPage(
    query,
    [
      { expression: sql.ref("authentication_method.created_at"), direction: "asc", type: "timestamp" },
      { expression: sql.ref("authentication_method.id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  const items = await Promise.all(
    rows.map(async (row): Promise<AuthenticationMethod> =>
      row.contact_id !== null && row.address_ciphertext !== null
        ? {
            id: row.id,
            type: "email",
            contactId: row.contact_id,
            address: await decryptEmailAddress(keyring, row.address_ciphertext),
            required: row.required,
            createdAt: row.created_at,
          }
        : { id: row.id, type: "authenticator-application", required: row.required, createdAt: row.created_at },
    ),
  );
  return { items, nextCursor };
}
