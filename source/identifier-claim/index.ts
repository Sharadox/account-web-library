import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { IdentifierAsker } from "@sharadox/account-web-library/identifier-availability/type";
import { identifierStatus } from "@sharadox/account-web-library/identifier-availability";
import type { IdentifierClaim } from "@sharadox/account-web-library/identifier-claim/type";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { encryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";

/**
 * Takes an Identifier for the asker, written as asked: a new one, one without an account (see `identifierStatus`),
 * or the asker's own (its writing changes). Refuses one linked to another account or held by someone else's
 * Punishment. (Two people creating the same new Identifier at the same instant: the second gets the database's
 * unique violation.) Linking it to the account is the caller's part, in the same transaction.
 *
 * @example
 * const claim = await claimIdentifier(transaction, { keyring, value: "Ana", contactIds: [contactId] });
 */
export function claimIdentifier(database: Kysely<AccountDatabase>, asker: IdentifierAsker): Promise<IdentifierClaim> {
  return inTransaction(database, async (transaction): Promise<IdentifierClaim> => {
    const holder = await identifierStatus(transaction, { ...asker, lock: true });
    switch (holder.status) {
      case "free": {
        const made = await transaction
          .insertInto("identifier")
          .values({
            ...(await encryptIdentifierValue(asker.keyring, asker.value)),
            ...(asker.now === undefined ? {} : { created_at: new Date(asker.now) }),
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return { claimed: true, identifierId: made.id };
      }
      case "orphan":
      case "own":
        await transaction
          .updateTable("identifier")
          .set(await encryptIdentifierValue(asker.keyring, asker.value))
          .where("id", "=", holder.identifierId)
          .execute();
        return { claimed: true, identifierId: holder.identifierId };
      default:
        return { claimed: false, reason: holder.status };
    }
  });
}
