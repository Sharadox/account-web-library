import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import type {
  DefinedPunishment,
  PunishmentCreate,
  PunishmentDelete,
  PunishmentRoleAdd,
  PunishmentRoleRemove,
} from "@sharadox/account-web-library/punishment/type";
import type { ApplicationActor } from "@sharadox/account-web-library/role/type";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

const owns = async (database: Kysely<AccountDatabase>, { actorAccountId, applicationId }: ApplicationActor) =>
  (await ownedApplication(database, { accountId: actorAccountId, applicationId })) !== undefined;

const definedId = async (
  database: Kysely<AccountDatabase>,
  table: "punishment" | "role",
  applicationId: string,
  identifier: string,
) =>
  (
    await database
      .selectFrom(table)
      .select("id")
      .where("application_id", "=", applicationId)
      .where(identifierIs("identifier", identifier))
      .executeTakeFirst()
  )?.id;

/**
 * Creates a Punishment of an Application (only the owner): a thing by identifier (`ban`; the words come from
 * internationalization), with no type: what it does is the Roles it gives while issued (`addPunishmentRole`).
 *
 * @example
 * await createPunishment(database, { actorAccountId, applicationId, identifier: "mute" });
 */
export async function createPunishment(
  database: Kysely<AccountDatabase>,
  { identifier, ...actor }: ApplicationActor & { identifier: string },
): Promise<PunishmentCreate> {
  if (!(await owns(database, actor))) return { created: false, reason: "owner" };
  if (!isDefinedIdentifier(identifier)) return { created: false, reason: "defined-identifier-invalid" };
  const punishment = await database
    .insertInto("punishment")
    .values({ application_id: actor.applicationId, identifier })
    .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing())
    .returning("id")
    .executeTakeFirst();
  return punishment
    ? { created: true, punishmentId: punishment.id }
    : { created: false, reason: "defined-identifier-taken" };
}

/**
 * Deletes a Punishment (only the owner): the Rules stop carrying it, and the Punishments issued of it go (their Roles
 * with them), without telling anyone.
 *
 * @example
 * await deletePunishment(database, { actorAccountId, applicationId, identifier: "mute" });
 */
export async function deletePunishment(
  database: Kysely<AccountDatabase>,
  { identifier, ...actor }: ApplicationActor & { identifier: string },
): Promise<PunishmentDelete> {
  if (!(await owns(database, actor))) return { deleted: false, reason: "owner" };
  const result = await database
    .deleteFrom("punishment")
    .where("application_id", "=", actor.applicationId)
    .where(identifierIs("identifier", identifier))
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * Makes a Punishment give a Role of the same Application while it is issued and in force (only the owner); twice
 * changes nothing.
 *
 * @example
 * await addPunishmentRole(database, { actorAccountId, applicationId, punishmentIdentifier: "mute", roleIdentifier: "muted" });
 */
export async function addPunishmentRole(
  database: Kysely<AccountDatabase>,
  {
    punishmentIdentifier,
    roleIdentifier,
    ...actor
  }: ApplicationActor & { punishmentIdentifier: string; roleIdentifier: string },
): Promise<PunishmentRoleAdd> {
  if (!(await owns(database, actor))) return { added: false, reason: "owner" };
  const punishment = await definedId(database, "punishment", actor.applicationId, punishmentIdentifier);
  const role = await definedId(database, "role", actor.applicationId, roleIdentifier);
  if (!punishment || !role) return { added: false, reason: "none" };
  await database
    .insertInto("punishment_role")
    .values({ punishment_id: punishment, role_id: role })
    .onConflict((conflict) => conflict.columns(["punishment_id", "role_id"]).doNothing())
    .execute();
  return { added: true };
}

/**
 * Makes a Punishment stop giving a Role (only the owner).
 *
 * @example
 * await removePunishmentRole(database, { actorAccountId, applicationId, punishmentIdentifier: "mute", roleIdentifier: "muted" });
 */
export async function removePunishmentRole(
  database: Kysely<AccountDatabase>,
  {
    punishmentIdentifier,
    roleIdentifier,
    ...actor
  }: ApplicationActor & { punishmentIdentifier: string; roleIdentifier: string },
): Promise<PunishmentRoleRemove> {
  if (!(await owns(database, actor))) return { removed: false, reason: "owner" };
  const punishment = await definedId(database, "punishment", actor.applicationId, punishmentIdentifier);
  const role = await definedId(database, "role", actor.applicationId, roleIdentifier);
  if (!punishment || !role) return { removed: false, reason: "none" };
  await database
    .deleteFrom("punishment_role")
    .where("punishment_id", "=", punishment)
    .where("role_id", "=", role)
    .execute();
  return { removed: true };
}

/**
 * An Application's Punishments, by identifier, each with the Roles it gives.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const punishments = await listPunishments(database, { applicationId }); // [{ id, identifier: "ban", roleIdentifiers: ["ban"] }]
 */
export async function listPunishments(
  database: Kysely<AccountDatabase>,
  { applicationId, ...page }: { applicationId: string } & PageInput,
): Promise<Page<DefinedPunishment>> {
  const { items: punishments, nextCursor } = await readPage(
    database.selectFrom("punishment").select(["id", "identifier"]).where("application_id", "=", applicationId),
    [
      { expression: sql`lower(identifier)`, direction: "asc", type: "text" },
      { expression: sql.ref("id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  const roles = await database
    .selectFrom("punishment_role")
    .innerJoin("role", "role.id", "punishment_role.role_id")
    .select(["punishment_role.punishment_id", "role.identifier"])
    .where("role.application_id", "=", applicationId)
    .where("punishment_role.punishment_id", "in", [...punishments.map(({ id }) => id), NO_ID])
    .orderBy((expression) => expression.fn("lower", ["role.identifier"]))
    .execute();
  const items = punishments.map(({ id, identifier }) => ({
    id,
    identifier,
    roleIdentifiers: roles.filter(({ punishment_id }) => punishment_id === id).map((role) => role.identifier),
  }));
  return { items, nextCursor };
}
