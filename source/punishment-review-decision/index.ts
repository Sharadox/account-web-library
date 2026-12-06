import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { communicate } from "@sharadox/account-web-library/communication";
import { findKindId } from "@sharadox/account-web-library/kind";
import type { PunishmentReviewDecisionResult } from "@sharadox/account-web-library/punishment-review-decision/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Decides a Punishment Review (only the owner of the Punishment's Application), once: `upheld` keeps the Punishment and
 * records the decision; `lifted` deletes the Punishment (and its reviews): nothing of it is kept. `deliver` tells the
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
): Promise<PunishmentReviewDecisionResult> {
  const { database } = server;
  if (!isUuid(punishmentReviewId)) return { decided: false, reason: "none" };
  const review = await database
    .selectFrom("punishment_review")
    .innerJoin("punishment", "punishment.id", "punishment_review.punishment_id")
    .innerJoin("rule", "rule.id", "punishment.rule_id")
    .innerJoin("application", "application.id", "rule.application_id")
    .leftJoin("punishment_review_decision", "punishment_review_decision.punishment_review_id", "punishment_review.id")
    .leftJoin("punishment_identifier", "punishment_identifier.punishment_id", "punishment.id")
    .leftJoin("account_identifier", "account_identifier.identifier_id", "punishment_identifier.identifier_id")
    .select([
      "punishment.id as punishment_id",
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
  if (outcome === "lifted") await database.deleteFrom("punishment").where("id", "=", review.punishment_id).execute();
  else
    await database
      .insertInto("punishment_review_decision")
      .values({
        punishment_review_id: punishmentReviewId,
        punishment_review_outcome_id: (await findKindId(database, "punishment_review_outcome", "upheld"))!,
        decided_at: new Date(now),
      })
      .execute();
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
