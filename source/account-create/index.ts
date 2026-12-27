import type { Kysely } from "kysely";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountCreate, AccountCreateResult } from "@sharadox/account-web-library/account-create/type";
import { checkAccountName } from "@sharadox/account-web-library/account-name";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";
import { encryptAccountName } from "@sharadox/account-web-library/account-name-field";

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
 * as a Contact Authentication Method, and membership of the Index Role of the Application and of its
 * sub-Applications (one sign-in works on all of them). Internal: the
 * Authentication flow calls it once the Contact's code was proven and a valid Name and Identifier were given.
 *
 * @example
 * const result = await createAccount(database, { keyring, name: "Ana", identifier: "ana", contactId, applicationIdentifier: "shop" });
 */
export async function createAccount(
  database: Kysely<AccountDatabase>,
  { keyring, name, identifier, contactId, applicationIdentifier, now = Date.now() }: AccountCreate,
): Promise<AccountCreateResult> {
  const checked = checkAccountName(name);
  if (!checked.valid) return { created: false, reason: "name" };
  try {
    return await inTransaction(database, async (transaction): Promise<AccountCreateResult> => {
      const account = await transaction
        .insertInto("account")
        .values({ name_ciphertext: await encryptAccountName(keyring, checked.name), created_at: new Date(now) })
        .returning("id")
        .executeTakeFirstOrThrow();
      const link = await linkContact(transaction, { accountId: account.id, contactId });
      if (!link.linked) throw new Refusal("contact-taken");
      const claim = await claimIdentifier(transaction, { keyring, value: identifier, contactIds: [contactId], now });
      if (!claim.claimed) throw new Refusal(`identifier-${claim.reason}`);
      await transaction
        .insertInto("account_identifier")
        .values({ account_id: account.id, identifier_id: claim.identifierId })
        .execute();
      if (applicationIdentifier) {
        // The Index Role of the Application signed up on, and of each of its sub-Applications (the same sign-in).
        const roles = await transaction
          .selectFrom("role_index")
          .innerJoin("application", "application.id", "role_index.application_id")
          .leftJoin("sub_application", "sub_application.application_id", "role_index.application_id")
          .leftJoin("application as parent", "parent.id", "sub_application.parent_application_id")
          .select("role_index.role_id as id")
          .where(({ or }) =>
            or([
              identifierIs("application.identifier", applicationIdentifier),
              identifierIs("parent.identifier", applicationIdentifier),
            ]),
          )
          .execute();
        if (roles.length > 0)
          await transaction
            .insertInto("account_role")
            .values(roles.map((role) => ({ account_id: account.id, role_id: role.id })))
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
