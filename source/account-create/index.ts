import type { Kysely } from "kysely";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountCreate, AccountCreateResult } from "@sharadox/account-web-library/account-create/type";
import { checkAccountName } from "@sharadox/account-web-library/account-name";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";

/** Thrown inside the transaction to undo it, carrying the reason to answer with. */
class Refusal extends Error {
  readonly reason: Exclude<AccountCreateResult, { created: true }>["reason"];
  constructor(reason: Refusal["reason"]) {
    super(reason);
    this.reason = reason;
  }
}

/**
 * Stores a new account, all at once: its Name, its Identifier (claimed: see `claimIdentifier`), its proven Contact
 * as a Contact Authentication Method, and membership of the Application's Index Role. Internal: the
 * Authentication flow calls it once the Contact's code was proven and a valid Name and Identifier were given.
 *
 * @example
 * const result = await createAccount(database, { name: "Ana", identifier: "ana", contactId, applicationIdentifier: "shop" });
 */
export async function createAccount(
  database: Kysely<AccountDatabase>,
  { name, identifier, contactId, applicationIdentifier, now = Date.now() }: AccountCreate,
): Promise<AccountCreateResult> {
  const checked = checkAccountName(name);
  if (!checked.valid) return { created: false, reason: "name" };
  try {
    return await inTransaction(database, async (transaction): Promise<AccountCreateResult> => {
      const account = await transaction
        .insertInto("account")
        .values({ name: checked.name, created_at: new Date(now) })
        .returning("id")
        .executeTakeFirstOrThrow();
      const link = await linkContact(transaction, { accountId: account.id, contactId });
      if (!link.linked) throw new Refusal("contact-taken");
      const claim = await claimIdentifier(transaction, { value: identifier, contactIds: [contactId], now });
      if (!claim.claimed) throw new Refusal(`identifier-${claim.reason}`);
      await transaction
        .insertInto("account_identifier")
        .values({ account_id: account.id, identifier_id: claim.identifierId })
        .execute();
      if (applicationIdentifier) {
        const role = await transaction
          .selectFrom("role")
          .innerJoin("application", "application.id", "role.application_id")
          .select("role.id")
          .where(identifierIs("application.identifier", applicationIdentifier))
          .where(identifierIs("role.identifier", "index"))
          .executeTakeFirst();
        if (role)
          await transaction.insertInto("account_role").values({ account_id: account.id, role_id: role.id }).execute();
      }
      return {
        created: true,
        accountId: account.id,
        identifierId: claim.identifierId,
        authenticationMethodId: link.authenticationMethodId,
      };
    });
  } catch (error) {
    if (error instanceof Refusal) return { created: false, reason: error.reason };
    throw error;
  }
}
