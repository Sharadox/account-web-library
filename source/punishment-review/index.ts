import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import {
  decryptPunishmentReviewStatement,
  encryptPunishmentReviewStatement,
} from "@sharadox/account-web-library/punishment-review-statement-field";
import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { activeIssuedPunishments } from "@sharadox/account-web-library/punishment-list";
import type {
  PunishmentReviewRequest,
  PunishmentReviewSummary,
} from "@sharadox/account-web-library/punishment-review/type";
import { readPage } from "@sharadox/account-web-library/page";
import {
  PUNISHMENT_REVIEW_LIMIT,
  PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH,
} from "@sharadox/account-web-library/punishment-review-limit";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

export { PUNISHMENT_REVIEW_LIMIT, PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH };

/**
 * Asks for a Punishment Review of one of the account's issued Punishments in force, with a statement (1 to 2000 characters once
 * trimmed); at most two per Punishment (the database refuses a third too, should two arrive at once).
 *
 * @example
 * await requestPunishmentReview(database, { keyring, accountId, issuedPunishmentId, statement: "It was someone else." });
 */
export async function requestPunishmentReview(
  database: Kysely<AccountDatabase>,
  {
    keyring,
    accountId,
    issuedPunishmentId,
    statement,
    now = Date.now(),
  }: { keyring: FieldKeyring; accountId: string; issuedPunishmentId: string; statement: string; now?: number },
): Promise<PunishmentReviewRequest> {
  const punishment = (await activeIssuedPunishments(database, { accountId, now })).find(
    (active) => active.issuedPunishmentId === issuedPunishmentId,
  );
  if (!punishment) return { requested: false, reason: "none" };
  const text = statement.trim();
  if (text.length < 1 || text.length > PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH)
    return { requested: false, reason: "statement" };
  if (punishment.reviewCount >= PUNISHMENT_REVIEW_LIMIT) return { requested: false, reason: "limit" };
  const review = await database
    .insertInto("punishment_review")
    .values({
      issued_punishment_id: issuedPunishmentId,
      statement_ciphertext: await encryptPunishmentReviewStatement(keyring, text),
      created_at: new Date(now),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { requested: true, punishmentReviewId: review.id };
}

/**
 * The Punishment Reviews of the Applications an account owns: those still to decide first, then the newest.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const reviews = await listPunishmentReviews(database, { keyring, actorAccountId });
 */
export async function listPunishmentReviews(
  database: Kysely<AccountDatabase>,
  { keyring, actorAccountId, ...page }: { keyring: FieldKeyring; actorAccountId: string } & PageInput,
): Promise<Page<PunishmentReviewSummary>> {
  const query = database
    .selectFrom("punishment_review")
    .innerJoin("issued_punishment", "issued_punishment.id", "punishment_review.issued_punishment_id")
    .innerJoin("punishment", "punishment.id", "issued_punishment.punishment_id")
    .innerJoin("rule", "rule.id", "issued_punishment.rule_id")
    .innerJoin("application", "application.id", "punishment.application_id")
    .leftJoin("punishment_review_decision", "punishment_review_decision.punishment_review_id", "punishment_review.id")
    .select((expression) => [
      "punishment_review.id",
      "punishment_review.issued_punishment_id",
      "punishment_review.statement_ciphertext",
      "punishment_review.created_at",
      "application.identifier as application_identifier",
      "punishment.identifier as punishment_identifier",
      "rule.identifier as rule_identifier",
      "punishment_review_decision.created_at as decided_at",
      expression
        .selectFrom("issued_punishment_identifier")
        .innerJoin("identifier", "identifier.id", "issued_punishment_identifier.identifier_id")
        .select("identifier.value_ciphertext")
        .whereRef("issued_punishment_identifier.issued_punishment_id", "=", "issued_punishment.id")
        .limit(1)
        .as("identifier"),
    ])
    .where("application.owner_account_id", "=", actorAccountId);
  const { items: rows, nextCursor } = await readPage(
    query,
    [
      { expression: sql`punishment_review_decision.id is not null`, direction: "asc", type: "boolean" },
      { expression: sql.ref("punishment_review.created_at"), direction: "desc", type: "timestamp" },
      { expression: sql.ref("punishment_review.id"), direction: "desc", type: "uuid" },
    ],
    page,
  );
  const items = await Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      issuedPunishmentId: row.issued_punishment_id,
      applicationIdentifier: row.application_identifier,
      punishmentIdentifier: row.punishment_identifier,
      ruleIdentifier: row.rule_identifier,
      identifier: row.identifier === null ? null : await decryptIdentifierValue(keyring, row.identifier),
      statement: await decryptPunishmentReviewStatement(keyring, row.statement_ciphertext),
      createdAt: row.created_at,
      decision: row.decided_at === null ? null : { outcome: "upheld" as const, decidedAt: row.decided_at },
    })),
  );
  return { items, nextCursor };
}
