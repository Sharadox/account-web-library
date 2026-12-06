import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { activePunishments } from "@sharadox/account-web-library/punishment-list";
import type {
  PunishmentReviewRequest,
  PunishmentReviewSummary,
} from "@sharadox/account-web-library/punishment-review/type";

/** The most Punishment Reviews one Punishment can have. */
export const PUNISHMENT_REVIEW_LIMIT = 2;

/** The longest statement, in characters. */
export const PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH = 2000;

/**
 * Asks for a Punishment Review of one of the account's active Punishments, with a statement (1 to 2000 characters once
 * trimmed); at most two per Punishment (the database refuses a third too, should two arrive at once).
 *
 * @example
 * await requestPunishmentReview(database, { accountId, punishmentId, statement: "It was someone else." });
 */
export async function requestPunishmentReview(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    punishmentId,
    statement,
    now = Date.now(),
  }: { accountId: string; punishmentId: string; statement: string; now?: number },
): Promise<PunishmentReviewRequest> {
  const punishment = (await activePunishments(database, { accountId, now })).find(
    (active) => active.punishmentId === punishmentId,
  );
  if (!punishment) return { requested: false, reason: "none" };
  const text = statement.trim();
  if (text.length < 1 || text.length > PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH)
    return { requested: false, reason: "statement" };
  if (punishment.reviewCount >= PUNISHMENT_REVIEW_LIMIT) return { requested: false, reason: "limit" };
  const review = await database
    .insertInto("punishment_review")
    .values({ punishment_id: punishmentId, statement: text, created_at: new Date(now) })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { requested: true, punishmentReviewId: review.id };
}

/**
 * The Punishment Reviews of the Applications an account owns: those still to decide first, then the newest.
 *
 * @example
 * const reviews = await listPunishmentReviews(database, { actorAccountId });
 */
export async function listPunishmentReviews(
  database: Kysely<AccountDatabase>,
  { actorAccountId }: { actorAccountId: string },
): Promise<PunishmentReviewSummary[]> {
  const rows = await database
    .selectFrom("punishment_review")
    .innerJoin("punishment", "punishment.id", "punishment_review.punishment_id")
    .innerJoin("rule", "rule.id", "punishment.rule_id")
    .innerJoin("application", "application.id", "rule.application_id")
    .leftJoin("punishment_review_decision", "punishment_review_decision.punishment_review_id", "punishment_review.id")
    .select((expression) => [
      "punishment_review.id",
      "punishment_review.punishment_id",
      "punishment_review.statement",
      "punishment_review.created_at",
      "application.identifier as application_identifier",
      "rule.identifier as rule_identifier",
      "punishment_review_decision.decided_at",
      expression
        .selectFrom("punishment_identifier")
        .innerJoin("identifier", "identifier.id", "punishment_identifier.identifier_id")
        .select("identifier.value")
        .whereRef("punishment_identifier.punishment_id", "=", "punishment.id")
        .limit(1)
        .as("identifier"),
    ])
    .where("application.owner_account_id", "=", actorAccountId)
    .orderBy((expression) => expression("punishment_review_decision.id", "is not", null))
    .orderBy("punishment_review.created_at", "desc")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    punishmentId: row.punishment_id,
    applicationIdentifier: row.application_identifier,
    ruleIdentifier: row.rule_identifier,
    identifier: row.identifier,
    statement: row.statement,
    createdAt: row.created_at,
    decision: row.decided_at === null ? null : { outcome: "upheld", decidedAt: row.decided_at },
  }));
}
