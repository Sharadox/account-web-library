import type { Kysely } from "kysely";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountCreation, AccountCreationResult } from "@sharadox/account-web-library/account-creation/type";
import { checkAccountName } from "@sharadox/account-web-library/account-name";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";

/** Thrown inside the transaction to undo it, carrying the reason to answer with. */
class Refusal extends Error {
  readonly reason: Exclude<AccountCreationResult, { created: true }>["reason"];
  constructor(reason: Refusal["reason"]) {
    super(reason);
    this.reason = reason;
  }
}

/**
 * Stores a new account, all at once: its Name, its Identifier (claimed: see `claimIdentifier`), its proven Contact
 * as a Contact Authentication Method, and membership of the Application's Index Authorization Group. Internal: the
 * Authentication flow calls it once the Contact's code was proven and a valid Name and Identifier were given.
 *
 * @example
 * const result = await createAccount(database, { name: "Ana", identifier: "ana", contactId, applicationIdentifier: "shop" });
 */
export async function createAccount(
  database: Kysely<AccountDatabase>,
  { name, identifier, contactId, applicationIdentifier, now = Date.now() }: AccountCreation,
): Promise<AccountCreationResult> {
  const checked = checkAccountName(name);
  if (!checked.valid) return { created: false, reason: "name" };
  try {
    return await inTransaction(database, async (transaction): Promise<AccountCreationResult> => {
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
        const group = await transaction
          .selectFrom("authorization_group")
          .innerJoin("application", "application.id", "authorization_group.application_id")
          .select("authorization_group.id")
          .where(identifierIs("application.identifier", applicationIdentifier))
          .where(identifierIs("authorization_group.identifier", "index"))
          .executeTakeFirst();
        if (group)
          await transaction
            .insertInto("account_authorization_group")
            .values({ account_id: account.id, authorization_group_id: group.id })
            .execute();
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
