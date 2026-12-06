import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ActivePenalty } from "@sharadox/account-web-library/penalty-list/type";

/**
 * The Penalties in force on an account (not ended), newest first: those attached to its Identifier and to any of its
 * Contacts, each once.
 *
 * @example
 * const penalties = await activePenalties(database, { accountId });
 */
export async function activePenalties(
  database: Kysely<AccountDatabase>,
  { accountId, now = Date.now() }: { accountId: string; now?: number },
): Promise<ActivePenalty[]> {
  const rows = await database
    .selectFrom("penalty")
    .innerJoin("rule", "rule.id", "penalty.rule_id")
    .innerJoin("application", "application.id", "rule.application_id")
    .leftJoin("rule_ban", "rule_ban.rule_id", "rule.id")
    .select((expression) => [
      "penalty.id",
      "penalty.created_at",
      "penalty.ends_at",
      "rule.key as rule_key",
      "application.key as application_key",
      "rule_ban.id as ban_id",
      expression
        .selectFrom("penalty_review")
        .select((count) => count.fn.countAll<string>().as("count"))
        .whereRef("penalty_review.penalty_id", "=", "penalty.id")
        .as("review_count"),
    ])
    .where((expression) =>
      expression.and([
        expression.or([expression("penalty.ends_at", "is", null), expression("penalty.ends_at", ">", new Date(now))]),
        expression.or([
          expression(
            "penalty.id",
            "in",
            expression
              .selectFrom("penalty_identifier")
              .innerJoin("account_identifier", "account_identifier.identifier_id", "penalty_identifier.identifier_id")
              .select("penalty_identifier.penalty_id")
              .where("account_identifier.account_id", "=", accountId),
          ),
          expression(
            "penalty.id",
            "in",
            expression
              .selectFrom("penalty_contact")
              .innerJoin("account_contact", "account_contact.contact_id", "penalty_contact.contact_id")
              .select("penalty_contact.penalty_id")
              .where("account_contact.account_id", "=", accountId),
          ),
        ]),
      ]),
    )
    .orderBy("penalty.created_at", "desc")
    .orderBy("penalty.id", "desc")
    .execute();
  return rows.map((row) => ({
    penaltyId: row.id,
    applicationKey: row.application_key,
    ruleKey: row.rule_key,
    ban: row.ban_id !== null,
    createdAt: row.created_at,
    endsAt: row.ends_at,
    reviewCount: Number(row.review_count),
  }));
}
