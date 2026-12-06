import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { PenaltyReviewDecisionResult } from "@sharadox/account-web-library/penalty-review-decision/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Decides a Penalty Review (only the owner of the Penalty's Application), once: `upheld` keeps the Penalty and
 * records the decision; `lifted` deletes the Penalty (and its reviews): nothing of it is kept.
 *
 * @example
 * await decidePenaltyReview(database, { actorAccountId, penaltyReviewId, outcome: "lifted" });
 */
export async function decidePenaltyReview(
  database: Kysely<AccountDatabase>,
  {
    actorAccountId,
    penaltyReviewId,
    outcome,
    now = Date.now(),
  }: { actorAccountId: string; penaltyReviewId: string; outcome: "upheld" | "lifted"; now?: number },
): Promise<PenaltyReviewDecisionResult> {
  if (!isUuid(penaltyReviewId)) return { decided: false, reason: "none" };
  const review = await database
    .selectFrom("penalty_review")
    .innerJoin("penalty", "penalty.id", "penalty_review.penalty_id")
    .innerJoin("rule", "rule.id", "penalty.rule_id")
    .innerJoin("application", "application.id", "rule.application_id")
    .leftJoin("penalty_review_decision", "penalty_review_decision.penalty_review_id", "penalty_review.id")
    .select(["penalty.id as penalty_id", "application.owner_account_id", "penalty_review_decision.id as decision_id"])
    .where("penalty_review.id", "=", penaltyReviewId)
    .executeTakeFirst();
  if (!review) return { decided: false, reason: "none" };
  if (review.owner_account_id !== actorAccountId) return { decided: false, reason: "owner" };
  if (review.decision_id !== null) return { decided: false, reason: "decided" };
  if (outcome === "lifted") await database.deleteFrom("penalty").where("id", "=", review.penalty_id).execute();
  else
    await database
      .insertInto("penalty_review_decision")
      .values({ penalty_review_id: penaltyReviewId, outcome: "upheld", decided_at: new Date(now) })
      .execute();
  return { decided: true };
}
