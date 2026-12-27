import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import type { IdentifierSet } from "@sharadox/account-web-library/identifier-set/type";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";

/**
 * Changes an account's Identifier, all at once, and frees the old one at once: the new Identifier is claimed (see
 * `claimIdentifier`); every issued Punishment attached to the old Identifier moves to the new one (a Ban included:
 * changing the Identifier escapes nothing); the old Identifier is deleted unless an issued Punishment still holds it
 * (one attached to both, until the daily cleanup).
 *
 * @example
 * const result = await setAccountIdentifier(database, { keyring, accountId, value: "ana-pires" });
 */
export function setAccountIdentifier(
  database: Kysely<AccountDatabase>,
  {
    keyring,
    accountId,
    value,
    now = Date.now(),
  }: { keyring: FieldKeyring; accountId: string; value: string; now?: number },
): Promise<IdentifierSet> {
  return inTransaction(database, async (transaction): Promise<IdentifierSet> => {
    const current = await transaction
      .selectFrom("account_identifier")
      .select(["id", "identifier_id"])
      .where("account_id", "=", accountId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const claim = await claimIdentifier(transaction, { keyring, value, accountId, now });
    if (!claim.claimed) return { changed: false, reason: claim.reason };
    if (claim.identifierId === current.identifier_id) return { changed: true, identifierId: claim.identifierId };
    await transaction
      .updateTable("account_identifier")
      .set({ identifier_id: claim.identifierId })
      .where("id", "=", current.id)
      .execute();
    // An issued Punishment already attached to the new Identifier keeps that link; the old one goes.
    await transaction
      .deleteFrom("issued_punishment_identifier")
      .where("identifier_id", "=", current.identifier_id)
      .where("issued_punishment_id", "in", (expression) =>
        expression
          .selectFrom("issued_punishment_identifier as held")
          .select("held.issued_punishment_id")
          .where("held.identifier_id", "=", claim.identifierId),
      )
      .execute();
    await transaction
      .updateTable("issued_punishment_identifier")
      .set({ identifier_id: claim.identifierId })
      .where("identifier_id", "=", current.identifier_id)
      .execute();
    await transaction.deleteFrom("identifier").where("id", "=", current.identifier_id).execute();
    return { changed: true, identifierId: claim.identifierId };
  });
}
