import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ActivePunishment, IssuedPunishmentView } from "@sharadox/account-web-library/punishment-list/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import type { PunishmentType } from "@sharadox/account-web-library/punishment-type/type";

/**
 * The Punishments in force on an account (not ended), newest first: those attached to its Identifier and to any of its
 * Contacts, each once.
 *
 * @example
 * const punishments = await activePunishments(database, { accountId });
 */
export async function activePunishments(
  database: Kysely<AccountDatabase>,
  { accountId, now = Date.now() }: { accountId: string; now?: number },
): Promise<ActivePunishment[]> {
  const rows = await database
    .selectFrom("punishment")
    .innerJoin("rule", "rule.id", "punishment.rule_id")
    .innerJoin("application", "application.id", "rule.application_id")
    .innerJoin("punishment_type", "punishment_type.id", "punishment.punishment_type_id")
    .select((expression) => [
      "punishment.id",
      "punishment.created_at",
      "punishment.ends_at",
      "rule.identifier as rule_identifier",
      "application.identifier as application_identifier",
      "punishment_type.identifier as type",
      expression
        .selectFrom("punishment_review")
        .select((count) => count.fn.countAll<string>().as("count"))
        .whereRef("punishment_review.punishment_id", "=", "punishment.id")
        .as("review_count"),
    ])
    .where((expression) =>
      expression.and([
        expression.or([
          expression("punishment.ends_at", "is", null),
          expression("punishment.ends_at", ">", new Date(now)),
        ]),
        expression.or([
          expression(
            "punishment.id",
            "in",
            expression
              .selectFrom("punishment_identifier")
              .innerJoin(
                "account_identifier",
                "account_identifier.identifier_id",
                "punishment_identifier.identifier_id",
              )
              .select("punishment_identifier.punishment_id")
              .where("account_identifier.account_id", "=", accountId),
          ),
          expression(
            "punishment.id",
            "in",
            expression
              .selectFrom("punishment_contact")
              .innerJoin("account_contact", "account_contact.contact_id", "punishment_contact.contact_id")
              .select("punishment_contact.punishment_id")
              .where("account_contact.account_id", "=", accountId),
          ),
        ]),
      ]),
    )
    .orderBy("punishment.created_at", "desc")
    .orderBy("punishment.id", "desc")
    .execute();
  return rows.map((row) => ({
    punishmentId: row.id,
    applicationIdentifier: row.application_identifier,
    ruleIdentifier: row.rule_identifier,
    type: row.type as PunishmentType,
    createdAt: row.created_at,
    endsAt: row.ends_at,
    reviewCount: Number(row.review_count),
  }));
}

/**
 * Every Punishment an Application issued, ended ones too, newest first, with the Identifier and Emails it holds: for
 * its owner only (undefined for anyone else).
 *
 * @example
 * const punishments = await listIssuedPunishments(database, { actorAccountId, applicationId });
 */
export async function listIssuedPunishments(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId }: { actorAccountId: string; applicationId: string },
): Promise<IssuedPunishmentView[] | undefined> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId }))) return undefined;
  const rows = await database
    .selectFrom("punishment")
    .innerJoin("rule", "rule.id", "punishment.rule_id")
    .innerJoin("punishment_type", "punishment_type.id", "punishment.punishment_type_id")
    .select((expression) => [
      "punishment.id",
      "punishment.created_at",
      "punishment.ends_at",
      "rule.identifier as rule_identifier",
      "punishment_type.identifier as type",
      expression
        .selectFrom("punishment_identifier")
        .innerJoin("identifier", "identifier.id", "punishment_identifier.identifier_id")
        .select("identifier.value")
        .whereRef("punishment_identifier.punishment_id", "=", "punishment.id")
        .limit(1)
        .as("identifier"),
      expression
        .selectFrom("punishment_review")
        .select((count) => count.fn.countAll<string>().as("count"))
        .whereRef("punishment_review.punishment_id", "=", "punishment.id")
        .as("review_count"),
    ])
    .where("rule.application_id", "=", applicationId)
    .orderBy("punishment.created_at", "desc")
    .orderBy("punishment.id", "desc")
    .execute();
  const emails = await database
    .selectFrom("punishment_contact")
    .innerJoin("email", "email.contact_id", "punishment_contact.contact_id")
    .select(["punishment_contact.punishment_id", "email.address"])
    .where(
      "punishment_contact.punishment_id",
      "in",
      rows.length > 0 ? rows.map(({ id }) => id) : ["00000000-0000-7000-8000-000000000000"],
    )
    .orderBy("email.address")
    .execute();
  return rows.map((row) => ({
    punishmentId: row.id,
    ruleIdentifier: row.rule_identifier,
    type: row.type as PunishmentType,
    createdAt: row.created_at,
    endsAt: row.ends_at,
    identifier: row.identifier ?? null,
    addresses: emails.filter(({ punishment_id }) => punishment_id === row.id).map(({ address }) => address),
    reviewCount: Number(row.review_count),
  }));
}
