import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { banState } from "@sharadox/account-web-library/ban-state";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import type { IdentifierChange } from "@sharadox/account-web-library/identifier-change/type";
import { claimIdentifier } from "@sharadox/account-web-library/identifier-claim";

/**
 * Changes an account's Identifier, all at once, and frees the old one at once: refused while the account is under an
 * active Ban; the new Identifier is claimed (see `claimIdentifier`); every Punishment that isn't a Ban moves from the
 * old Identifier to the new one; the old Identifier is deleted unless a Punishment still holds it (an ended Ban, until
 * the daily cleanup).
 *
 * @example
 * const result = await changeIdentifier(database, { accountId, value: "ana-pires" });
 */
export function changeIdentifier(
  database: Kysely<AccountDatabase>,
  { accountId, value, now = Date.now() }: { accountId: string; value: string; now?: number },
): Promise<IdentifierChange> {
  return inTransaction(database, async (transaction): Promise<IdentifierChange> => {
    const current = await transaction
      .selectFrom("account_identifier")
      .select(["id", "identifier_id"])
      .where("account_id", "=", accountId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if ((await banState(transaction, { accountId, now })).banned) return { changed: false, reason: "ban" };
    const claim = await claimIdentifier(transaction, { value, accountId, now });
    if (!claim.claimed) return { changed: false, reason: claim.reason };
    if (claim.identifierId === current.identifier_id) return { changed: true, identifierId: claim.identifierId };
    await transaction
      .updateTable("account_identifier")
      .set({ identifier_id: claim.identifierId })
      .where("id", "=", current.id)
      .execute();
    const moving = transaction
      .selectFrom("punishment")
      .innerJoin("punishment_type", "punishment_type.id", "punishment.punishment_type_id")
      .select("punishment.id")
      .where("punishment_type.identifier", "<>", "ban");
    await transaction
      .deleteFrom("punishment_identifier")
      .where("identifier_id", "=", current.identifier_id)
      .where("punishment_id", "in", moving)
      .where("punishment_id", "in", (expression) =>
        expression
          .selectFrom("punishment_identifier as held")
          .select("held.punishment_id")
          .where("held.identifier_id", "=", claim.identifierId),
      )
      .execute();
    await transaction
      .updateTable("punishment_identifier")
      .set({ identifier_id: claim.identifierId })
      .where("identifier_id", "=", current.identifier_id)
      .where("punishment_id", "in", moving)
      .execute();
    await transaction
      .deleteFrom("identifier")
      .where("id", "=", current.identifier_id)
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(selectFrom("punishment_identifier").select("id").where("identifier_id", "=", current.identifier_id)),
        ),
      )
      .execute();
    return { changed: true, identifierId: claim.identifierId };
  });
}
