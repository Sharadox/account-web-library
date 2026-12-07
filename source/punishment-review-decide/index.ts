import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { communicate } from "@sharadox/account-web-library/communication";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import type { PunishmentReviewDecideResult } from "@sharadox/account-web-library/punishment-review-decide/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Decides a Punishment Review (only the owner of the Punishment's Application), once: `upheld` keeps the issued
 * Punishment and records the decision (a `punishment_review_decision` row with its `punishment_review_decision_upheld` row); `lifted` deletes the issued Punishment (its reviews and the Roles it gave
 * with it): nothing of it is kept. `deliver` tells the
 * punished account (`punishment-review-decided`), when it still exists.
 *
 * @example
 * const result = await decidePunishmentReview(server, { actorAccountId, punishmentReviewId, outcome: "lifted" });
 * if (result.decided) after(result.deliver);
 */
export async function decidePunishmentReview(
  server: AccountServer,
  {
    actorAccountId,
    punishmentReviewId,
    outcome,
    now = Date.now(),
  }: { actorAccountId: string; punishmentReviewId: string; outcome: "upheld" | "lifted"; now?: number },
): Promise<PunishmentReviewDecideResult> {
  const { database } = server;
  if (!isUuid(punishmentReviewId)) return { decided: false, reason: "none" };
  const review = await database
    .selectFrom("punishment_review")
    .innerJoin("issued_punishment", "issued_punishment.id", "punishment_review.issued_punishment_id")
    .innerJoin("punishment", "punishment.id", "issued_punishment.punishment_id")
    .innerJoin("application", "application.id", "punishment.application_id")
    .leftJoin("punishment_review_decision", "punishment_review_decision.punishment_review_id", "punishment_review.id")
    .leftJoin(
      "issued_punishment_identifier",
      "issued_punishment_identifier.issued_punishment_id",
      "issued_punishment.id",
    )
    .leftJoin("account_identifier", "account_identifier.identifier_id", "issued_punishment_identifier.identifier_id")
    .select([
      "issued_punishment.id as issued_punishment_id",
      "application.owner_account_id",
      "application.identifier as application",
      "punishment_review_decision.id as decision_id",
      "account_identifier.account_id",
    ])
    .where("punishment_review.id", "=", punishmentReviewId)
    .executeTakeFirst();
  if (!review) return { decided: false, reason: "none" };
  if (review.owner_account_id !== actorAccountId) return { decided: false, reason: "owner" };
  if (review.decision_id !== null) return { decided: false, reason: "decided" };
  if (outcome === "lifted")
    await database.deleteFrom("issued_punishment").where("id", "=", review.issued_punishment_id).execute();
  else
    await inTransaction(database, async (transaction) => {
      const decision = await transaction
        .insertInto("punishment_review_decision")
        .values({ punishment_review_id: punishmentReviewId, created_at: new Date(now) })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto("punishment_review_decision_upheld")
        .values({ punishment_review_decision_id: decision.id, created_at: new Date(now) })
        .execute();
    });
  const accountId = review.account_id;
  return {
    decided: true,
    deliver: async () => {
      if (accountId === null) return;
      await communicate(server, {
        accountId,
        content: { kind: "punishment-review-decided", application: review.application, outcome },
        now,
      });
    },
  };
}
