import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { sql, type ExpressionBuilder, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { ActiveIssuedPunishment, IssuedPunishmentView } from "@sharadox/account-web-library/punishment-list/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

/**
 * The condition that an issued Punishment is in force at `now` and held by the account, through its Identifier or
 * one of its Contacts (deleting the account and coming back with the same Email or Identifier finds it again).
 *
 * @example
 * database.selectFrom("issued_punishment").where((expression) => heldByAccount(expression, { accountId, now }));
 */
export function heldByAccount(
  expression: ExpressionBuilder<AccountDatabase, "issued_punishment">,
  { accountId, now }: { accountId: string; now: number },
) {
  return expression.and([
    expression.not(
      expression.exists(
        expression
          .selectFrom("issued_punishment_end")
          .select("issued_punishment_end.id")
          .whereRef("issued_punishment_end.issued_punishment_id", "=", "issued_punishment.id")
          .where("issued_punishment_end.ends_at", "<=", new Date(now)),
      ),
    ),
    expression.or([
      expression(
        "issued_punishment.id",
        "in",
        expression
          .selectFrom("issued_punishment_identifier")
          .innerJoin(
            "account_identifier",
            "account_identifier.identifier_id",
            "issued_punishment_identifier.identifier_id",
          )
          .select("issued_punishment_identifier.issued_punishment_id")
          .where("account_identifier.account_id", "=", accountId),
      ),
      expression(
        "issued_punishment.id",
        "in",
        expression
          .selectFrom("issued_punishment_contact")
          .innerJoin("account_contact", "account_contact.contact_id", "issued_punishment_contact.contact_id")
          .select("issued_punishment_contact.issued_punishment_id")
          .where("account_contact.account_id", "=", accountId),
      ),
    ]),
  ]);
}

/** The Roles each issued Punishment gives, by its id. */
const givenRoles = async (database: Kysely<AccountDatabase>, issuedPunishmentIds: string[]) => {
  const rows = await database
    .selectFrom("issued_punishment")
    .innerJoin("punishment_role", "punishment_role.punishment_id", "issued_punishment.punishment_id")
    .innerJoin("role", "role.id", "punishment_role.role_id")
    .select(["issued_punishment.id", "role.identifier"])
    .where("issued_punishment.id", "in", [...issuedPunishmentIds, NO_ID])
    .orderBy((expression) => expression.fn("lower", ["role.identifier"]))
    .execute();
  return (id: string) => rows.filter((row) => row.id === id).map(({ identifier }) => identifier);
};

/**
 * The Punishments issued to an account and in force (not ended), newest first, in one Application or all: those
 * attached to its Identifier and to any of its Contacts, each once, with the Roles each gives.
 *
 * @example
 * const punishments = await activeIssuedPunishments(database, { accountId, applicationId });
 */
export async function activeIssuedPunishments(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId, now = Date.now() }: { accountId: string; applicationId?: string; now?: number },
): Promise<ActiveIssuedPunishment[]> {
  let query = database
    .selectFrom("issued_punishment")
    .innerJoin("punishment", "punishment.id", "issued_punishment.punishment_id")
    .innerJoin("rule", "rule.id", "issued_punishment.rule_id")
    .innerJoin("application", "application.id", "punishment.application_id")
    .leftJoin("issued_punishment_end", "issued_punishment_end.issued_punishment_id", "issued_punishment.id")
    .select((expression) => [
      "issued_punishment.id",
      "issued_punishment.created_at",
      "issued_punishment_end.ends_at",
      "punishment.identifier as punishment_identifier",
      "rule.identifier as rule_identifier",
      "application.identifier as application_identifier",
      expression
        .selectFrom("punishment_review")
        .select((count) => count.fn.countAll<string>().as("count"))
        .whereRef("punishment_review.issued_punishment_id", "=", "issued_punishment.id")
        .as("review_count"),
    ])
    .where((expression) => heldByAccount(expression, { accountId, now }));
  if (applicationId !== undefined) query = query.where("punishment.application_id", "=", applicationId);
  const rows = await query
    .orderBy("issued_punishment.created_at", "desc")
    .orderBy("issued_punishment.id", "desc")
    .execute();
  const roles = await givenRoles(
    database,
    rows.map(({ id }) => id),
  );
  return rows.map((row) => ({
    issuedPunishmentId: row.id,
    applicationIdentifier: row.application_identifier,
    punishmentIdentifier: row.punishment_identifier,
    ruleIdentifier: row.rule_identifier,
    roleIdentifiers: roles(row.id),
    createdAt: row.created_at,
    endsAt: row.ends_at,
    reviewCount: Number(row.review_count),
  }));
}

/**
 * A page of the Punishments an Application issued (100 unless `limit` asks for fewer, after `cursor`), ended ones too, newest first, with the Identifier and Emails it holds: for
 * its owner only (undefined for anyone else).
 *
 * @example
 * const punishments = await listIssuedPunishments(database, { keyring, actorAccountId, applicationId });
 */
export async function listIssuedPunishments(
  database: Kysely<AccountDatabase>,
  {
    keyring,
    actorAccountId,
    applicationId,
    ...page
  }: { keyring: FieldKeyring; actorAccountId: string; applicationId: string } & PageInput,
): Promise<Page<IssuedPunishmentView> | undefined> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId }))) return undefined;
  const query = database
    .selectFrom("issued_punishment")
    .innerJoin("punishment", "punishment.id", "issued_punishment.punishment_id")
    .innerJoin("rule", "rule.id", "issued_punishment.rule_id")
    .leftJoin("issued_punishment_end", "issued_punishment_end.issued_punishment_id", "issued_punishment.id")
    .select((expression) => [
      "issued_punishment.id",
      "issued_punishment.created_at",
      "issued_punishment_end.ends_at",
      "rule.identifier as rule_identifier",
      "punishment.identifier as punishment_identifier",
      expression
        .selectFrom("issued_punishment_identifier")
        .innerJoin("identifier", "identifier.id", "issued_punishment_identifier.identifier_id")
        .select("identifier.value_ciphertext")
        .whereRef("issued_punishment_identifier.issued_punishment_id", "=", "issued_punishment.id")
        .limit(1)
        .as("identifier"),
      expression
        .selectFrom("punishment_review")
        .select((count) => count.fn.countAll<string>().as("count"))
        .whereRef("punishment_review.issued_punishment_id", "=", "issued_punishment.id")
        .as("review_count"),
    ])
    .where("punishment.application_id", "=", applicationId);
  const { items: rows, nextCursor } = await readPage(
    query,
    [
      { expression: sql.ref("issued_punishment.created_at"), direction: "desc", type: "timestamp" },
      { expression: sql.ref("issued_punishment.id"), direction: "desc", type: "uuid" },
    ],
    page,
  );
  const emailRows = await database
    .selectFrom("issued_punishment_contact")
    .innerJoin("email", "email.contact_id", "issued_punishment_contact.contact_id")
    .select(["issued_punishment_contact.issued_punishment_id", "email.address_ciphertext"])
    .where("issued_punishment_contact.issued_punishment_id", "in", [...rows.map(({ id }) => id), NO_ID])
    .execute();
  // Opened, then in alphabetical order (the database can't sort what it can't read).
  const emails = (
    await Promise.all(
      emailRows.map(async ({ issued_punishment_id, address_ciphertext }) => ({
        issued_punishment_id,
        address: await decryptEmailAddress(keyring, address_ciphertext),
      })),
    )
  ).sort((one, other) => one.address.localeCompare(other.address));
  const items = await Promise.all(
    rows.map(async (row) => ({
      issuedPunishmentId: row.id,
      punishmentIdentifier: row.punishment_identifier,
      ruleIdentifier: row.rule_identifier,
      createdAt: row.created_at,
      endsAt: row.ends_at,
      identifier: row.identifier === null ? null : await decryptIdentifierValue(keyring, row.identifier),
      addresses: emails
        .filter(({ issued_punishment_id }) => issued_punishment_id === row.id)
        .map(({ address }) => address),
      reviewCount: Number(row.review_count),
    })),
  );
  return { items, nextCursor };
}
