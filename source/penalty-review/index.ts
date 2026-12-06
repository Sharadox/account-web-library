import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { activePenalties } from "@sharadox/account-web-library/penalty-list";
import type { PenaltyReviewRequest, PenaltyReviewSummary } from "@sharadox/account-web-library/penalty-review/type";

/** The most Penalty Reviews one Penalty can have. */
export const PENALTY_REVIEW_LIMIT = 2;

/** The longest statement, in characters. */
export const PENALTY_REVIEW_STATEMENT_MAXIMUM_LENGTH = 2000;

/**
 * Asks for a Penalty Review of one of the account's active Penalties, with a statement (1 to 2000 characters once
 * trimmed); at most two per Penalty (the database refuses a third too, should two arrive at once).
 *
 * @example
 * await requestPenaltyReview(database, { accountId, penaltyId, statement: "It was someone else." });
 */
export async function requestPenaltyReview(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    penaltyId,
    statement,
    now = Date.now(),
  }: { accountId: string; penaltyId: string; statement: string; now?: number },
): Promise<PenaltyReviewRequest> {
  const penalty = (await activePenalties(database, { accountId, now })).find(
    (active) => active.penaltyId === penaltyId,
  );
  if (!penalty) return { requested: false, reason: "none" };
  const text = statement.trim();
  if (text.length < 1 || text.length > PENALTY_REVIEW_STATEMENT_MAXIMUM_LENGTH)
    return { requested: false, reason: "statement" };
  if (penalty.reviewCount >= PENALTY_REVIEW_LIMIT) return { requested: false, reason: "limit" };
  const review = await database
    .insertInto("penalty_review")
    .values({ penalty_id: penaltyId, statement: text, created_at: new Date(now) })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { requested: true, penaltyReviewId: review.id };
}

/**
 * The Penalty Reviews of the Applications an account owns: those still to decide first, then the newest.
 *
 * @example
 * const reviews = await listPenaltyReviews(database, { actorAccountId });
 */
export async function listPenaltyReviews(
  database: Kysely<AccountDatabase>,
  { actorAccountId }: { actorAccountId: string },
): Promise<PenaltyReviewSummary[]> {
  const rows = await database
    .selectFrom("penalty_review")
    .innerJoin("penalty", "penalty.id", "penalty_review.penalty_id")
    .innerJoin("rule", "rule.id", "penalty.rule_id")
    .innerJoin("application", "application.id", "rule.application_id")
    .leftJoin("penalty_review_decision", "penalty_review_decision.penalty_review_id", "penalty_review.id")
    .select((expression) => [
      "penalty_review.id",
      "penalty_review.penalty_id",
      "penalty_review.statement",
      "penalty_review.created_at",
      "application.key as application_key",
      "rule.key as rule_key",
      "penalty_review_decision.decided_at",
      expression
        .selectFrom("penalty_identifier")
        .innerJoin("identifier", "identifier.id", "penalty_identifier.identifier_id")
        .select("identifier.value")
        .whereRef("penalty_identifier.penalty_id", "=", "penalty.id")
        .limit(1)
        .as("identifier"),
    ])
    .where("application.owner_account_id", "=", actorAccountId)
    .orderBy((expression) => expression("penalty_review_decision.id", "is not", null))
    .orderBy("penalty_review.created_at", "desc")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    penaltyId: row.penalty_id,
    applicationKey: row.application_key,
    ruleKey: row.rule_key,
    identifier: row.identifier,
    statement: row.statement,
    createdAt: row.created_at,
    decision: row.decided_at === null ? null : { outcome: "upheld", decidedAt: row.decided_at },
  }));
}
