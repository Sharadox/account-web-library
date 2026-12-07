import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AuthenticationMethod } from "@sharadox/account-web-library/authentication-method/type";

/**
 * An account's Authentication Methods, oldest first: its Emails (Contacts) and its Authenticator Applications
 * (Devices), each with whether it is Required.
 *
 * @example
 * const methods = await listAuthenticationMethods(database, { accountId });
 */
export async function listAuthenticationMethods(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<AuthenticationMethod[]> {
  const rows = await database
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
      "email.address",
    ])
    .where("authentication_method.account_id", "=", accountId)
    .orderBy("authentication_method.created_at")
    .orderBy("authentication_method.id")
    .execute();
  return rows.map((row): AuthenticationMethod =>
    row.contact_id !== null && row.address !== null
      ? {
          id: row.id,
          kind: "email",
          contactId: row.contact_id,
          address: row.address,
          required: row.required,
          createdAt: row.created_at,
        }
      : { id: row.id, kind: "authenticator-application", required: row.required, createdAt: row.created_at },
  );
}
