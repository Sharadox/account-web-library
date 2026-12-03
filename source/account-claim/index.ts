import type { Kysely } from "kysely";
import type { AccountClaims } from "@sharadox/account-web-library/account-claim/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * What a client may know about an account: its id always, the name and identifier with `profile`, and the first
 * verified email with `email`. Undefined for an unknown account.
 *
 * @example
 * return Response.json(await accountClaims(database, { accountId, scope: access.scope }));
 */
export async function accountClaims(
  database: Kysely<AccountDatabase>,
  { accountId, scope }: { accountId: string; scope: string[] },
): Promise<AccountClaims | undefined> {
  const account = await database
    .selectFrom("account")
    .innerJoin("identifier", "identifier.account_id", "account.id")
    .select(["account.name", "identifier.value as identifier"])
    .where("account.id", "=", accountId)
    .executeTakeFirst();
  if (!account) return undefined;
  const contact = scope.includes("email")
    ? await database
        .selectFrom("contact")
        .select("value")
        .where("account_id", "=", accountId)
        .where("kind", "=", "email")
        .where("verified_at", "is not", null)
        .orderBy("verified_at")
        .orderBy("id")
        .executeTakeFirst()
    : undefined;
  return {
    sub: accountId,
    ...(scope.includes("profile") ? { name: account.name, preferred_username: account.identifier } : {}),
    ...(contact ? { email: contact.value, email_verified: true } : {}),
  };
}
