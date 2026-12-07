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
 * const methods = await listAuthenticationMethods(database, { accountId });
 */
export async function listAuthenticationMethods(
  database: Kysely<AccountDatabase>,
  { accountId, kind, ...page }: { accountId: string; kind?: AuthenticationMethod["kind"] } & PageInput,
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
      "email.address",
    ])
    .where("authentication_method.account_id", "=", accountId);
  if (kind !== undefined) query = query.where("email.address", kind === "email" ? "is not" : "is", null);
  const { items: rows, nextCursor } = await readPage(
    query,
    [
      { expression: sql.ref("authentication_method.created_at"), direction: "asc", type: "timestamp" },
      { expression: sql.ref("authentication_method.id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  const items = rows.map((row): AuthenticationMethod =>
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
  return { items, nextCursor };
}
