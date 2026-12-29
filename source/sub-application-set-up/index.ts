import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { SubApplicationSetUp } from "@sharadox/account-web-library/sub-application-set-up/type";
import { BAN_PUNISHMENT } from "@sharadox/account-web-library/account-application";
import { setApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { Effect } from "@sharadox/account-web-library/role/type";
import type { Way } from "@sharadox/account-web-library/way/type";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import { addLanguage } from "@sharadox/account-web-library/language-add";
import { findOrCreatePreparedAccount } from "@sharadox/account-web-library/prepared-account";
import { findOrCreateIndexRole, findOrCreateRole } from "@sharadox/account-web-library/role";
import { WAYS, isWay, wayTables } from "@sharadox/account-web-library/way";
import { declareCommunication } from "@sharadox/account-web-library/declared-communication";
import { addApplicationAddress, isApplicationAddress } from "@sharadox/account-web-library/application-address";

/** Its Index, Ban and entry Roles' identifiers, from its `rolePrefix`. */
const ownRoles = ({ rolePrefix }: SubApplicationSetUp) => ({
  index: `${rolePrefix}-index`,
  ban: `${rolePrefix}-ban`,
  entry: `${rolePrefix}-entry`,
});

/** Throws on a declaration that can't be set up, before anything is written. */
const checkDeclaration = (declaration: SubApplicationSetUp) => {
  for (const address of declaration.returnAddresses ?? [])
    if (!isApplicationAddress(address))
      throw new Error(
        `the Application "${declaration.identifier}" declares the return address "${address}", which isn't one`,
      );
  const { identifier, actions, roles, previewAccounts = [], communications = [], banExceptions = [] } = declaration;
  const own = ownRoles(declaration);
  const communicationIdentifiers = new Set<string>();
  for (const communication of communications) {
    declareCommunication(communication);
    if (communicationIdentifiers.has(communication.identifier))
      throw new Error(`the Communication "${communication.identifier}" is declared twice`);
    communicationIdentifiers.add(communication.identifier);
  }
  const declared = new Set(
    actions.flatMap((action) =>
      WAYS.filter((way) => action.ways[way]).map((way) => `${action.identifier.toLowerCase()}:${way}`),
    ),
  );
  const roleIdentifiers = new Set([own.index, ...roles.map((role) => role.identifier.toLowerCase())]);
  for (const role of roles) {
    if ([own.ban, own.entry].includes(role.identifier.toLowerCase()))
      throw new Error(`the Role "${role.identifier}" is set up by itself in the Application "${identifier}"`);
    for (const [actionIdentifier, ways] of Object.entries(role.actions))
      for (const way of ways)
        if (!isWay(way) || !declared.has(`${actionIdentifier.toLowerCase()}:${way}`))
          throw new Error(
            `the Role "${role.identifier}" permits "${actionIdentifier}:${way}", which isn't a declared way of a declared Action`,
          );
  }
  for (const { action, way } of banExceptions)
    if (!declared.has(`${action.toLowerCase()}:${way}`))
      throw new Error(`the ban exception "${action}:${way}" isn't a declared way of a declared Action`);
  for (const account of previewAccounts)
    for (const role of account.roles)
      if (!roleIdentifiers.has(role.toLowerCase()))
        throw new Error(`the preview account "${account.identifier}" is given "${role}", which isn't a declared Role`);
};

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

/** A list of ids for `in`, never empty. */
const ids = (list: readonly string[]) => [...list, NO_ID];

/**
 * The declared Actions' ids by lowercase identifier: those the Application has are read, only the missing ones made
 * (an unchanged declaration writes nothing).
 */
async function writeActions(
  transaction: Kysely<AccountDatabase>,
  applicationId: string,
  actions: SubApplicationSetUp["actions"],
): Promise<Map<string, string>> {
  const read = async () =>
    new Map(
      (
        await transaction
          .selectFrom("action")
          .select(["id", "identifier"])
          .where("application_id", "=", applicationId)
          .execute()
      ).map((row) => [row.identifier.toLowerCase(), row.id]),
    );
  const known = await read();
  const missing = actions.filter((action) => !known.has(action.identifier.toLowerCase()));
  if (missing.length === 0) return known;
  await transaction
    .insertInto("action")
    .values(missing.map((action) => ({ application_id: applicationId, identifier: action.identifier })))
    .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing())
    .execute();
  return read();
}

/**
 * Makes the Application's declared Communications exactly as declared, from what is there (three reads): each
 * Communication made when missing (a new one goes on every type), linked to the Application, and the links to those
 * it no longer declares gone. Throws for one another Application declares. Unchanged, it writes nothing.
 */
async function writeCommunications(
  transaction: Kysely<AccountDatabase>,
  applicationId: string,
  communications: readonly { identifier: string }[],
): Promise<void> {
  const wanted = communications.map(({ identifier }) => identifier);
  const read = () =>
    transaction
      .selectFrom("communication")
      .leftJoin("declared_communication", "declared_communication.communication_id", "communication.id")
      .select(["communication.id", "communication.identifier", "declared_communication.application_id"])
      .where(sql<boolean>`lower(communication.identifier) in (${sql.join([...wanted, ""])})`)
      .execute();
  let rows = await read();
  const missing = wanted.filter((identifier) => !rows.some((row) => row.identifier === identifier));
  if (missing.length > 0) {
    await transaction
      .insertInto("communication")
      .values(missing.map((identifier) => ({ identifier })))
      .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
      .execute();
    rows = await read();
  }
  const other = rows.find((row) => row.application_id !== null && row.application_id !== applicationId);
  if (other) throw new Error(`the Communication "${other.identifier}" is declared by another Application`);
  const linked = await transaction
    .selectFrom("declared_communication")
    .select(["id", "communication_id"])
    .where("application_id", "=", applicationId)
    .execute();
  const ids = new Set(rows.map(({ id }) => id));
  const gone = linked.filter(({ communication_id }) => !ids.has(communication_id)).map(({ id }) => id);
  if (gone.length > 0) await transaction.deleteFrom("declared_communication").where("id", "in", gone).execute();
  const unlinked = rows.filter((row) => row.application_id === null);
  if (unlinked.length > 0)
    await transaction
      .insertInto("declared_communication")
      .values(unlinked.map(({ id }) => ({ communication_id: id, application_id: applicationId })))
      .execute();
}

/**
 * Makes one way of the declared Actions exactly as declared, from what is there (one read): the way's row of each
 * Action declaring it, with its Authentication requirement, and none for an Action that doesn't (its Roles' links go
 * with it). Answers the way's row id by the Action's lowercase identifier. Unchanged, it writes nothing.
 */
async function writeActionWays(
  transaction: Kysely<AccountDatabase>,
  way: Way,
  actions: SubApplicationSetUp["actions"],
  actionIds: ReadonlyMap<string, string>,
): Promise<Map<string, string>> {
  const tables = wayTables(way);
  const read = () =>
    transaction
      .selectFrom(tables.action)
      .select((expression) => [
        `${tables.action}.id`,
        `${tables.action}.action_id`,
        expression
          .exists(
            expression
              .selectFrom(tables.authenticationRequired)
              .select(`${tables.authenticationRequired}.id`)
              .whereRef(`${tables.authenticationRequired}.${tables.actionColumn}`, "=", `${tables.action}.id`),
          )
          .$castTo<boolean>()
          .as("requires_authentication"),
      ])
      .where("action_id", "in", ids([...actionIds.values()]))
      .execute();
  let rows = await read();
  const rowOf = (actionId: string) => rows.find((row) => row.action_id === actionId);
  const declared = actions.map((action) => ({
    actionId: actionIds.get(action.identifier.toLowerCase())!,
    setting: action.ways[way],
  }));
  const gone = declared.filter(({ actionId, setting }) => !setting && rowOf(actionId)).map(({ actionId }) => actionId);
  if (gone.length > 0) await transaction.deleteFrom(tables.action).where("action_id", "in", gone).execute();
  const made = declared.filter(({ actionId, setting }) => setting && !rowOf(actionId)).map(({ actionId }) => actionId);
  if (made.length > 0) {
    await transaction
      .insertInto(tables.action)
      .values(made.map((actionId) => ({ action_id: actionId })))
      .onConflict((conflict) => conflict.column("action_id").doNothing())
      .execute();
    rows = await read();
  }
  const kept = declared
    .filter(({ setting }) => setting)
    .map(({ actionId, setting }) => ({ row: rowOf(actionId)!, setting: setting! }));
  const required = kept.filter(({ row, setting }) => setting.requiresAuthentication && !row.requires_authentication);
  if (required.length > 0)
    await transaction
      .insertInto(tables.authenticationRequired)
      .values(required.map(({ row }) => ({ [tables.actionColumn]: row.id }) as { action_create_id: string }))
      .onConflict((conflict) => conflict.column(tables.actionColumn).doNothing())
      .execute();
  const free = kept.filter(({ row, setting }) => !setting.requiresAuthentication && row.requires_authentication);
  if (free.length > 0)
    await transaction
      .deleteFrom(tables.authenticationRequired)
      .where(
        tables.actionColumn,
        "in",
        free.map(({ row }) => row.id),
      )
      .execute();
  const byIdentifier = new Map<string, string>();
  for (const action of actions) {
    const row = rowOf(actionIds.get(action.identifier.toLowerCase())!);
    if (row && action.ways[way]) byIdentifier.set(action.identifier.toLowerCase(), row.id);
  }
  return byIdentifier;
}

/**
 * Makes the declared Roles' links to one way of the declared Actions exactly as declared, from what is there (one
 * read): the Ban Role prohibits each but the ban exceptions (and has no link to those); each declared Role (the Index Role among them) permits those it lists and has no
 * link to the others. Links to what isn't declared stay. Unchanged, it writes nothing.
 */
async function writeRoleWays(
  transaction: Kysely<AccountDatabase>,
  way: Way,
  {
    actionWayIds,
    ban,
    banExcepted,
    roleIds,
    permitted,
  }: {
    actionWayIds: ReadonlyMap<string, string>;
    ban: string;
    banExcepted: ReadonlySet<string>;
    roleIds: ReadonlyMap<string, string>;
    permitted: ReadonlyMap<string, ReadonlySet<string>>;
  },
): Promise<void> {
  if (actionWayIds.size === 0) return;
  const tables = wayTables(way);
  const links = await transaction
    .selectFrom(tables.roleAction)
    .select((expression) => [
      `${tables.roleAction}.id`,
      `${tables.roleAction}.role_id`,
      `${tables.roleAction}.${tables.actionColumn} as action_way_id`,
      expression
        .exists(
          expression
            .selectFrom(tables.permission)
            .select(`${tables.permission}.id`)
            .whereRef(`${tables.permission}.${tables.roleActionColumn}`, "=", `${tables.roleAction}.id`),
        )
        .$castTo<boolean>()
        .as("permits"),
      expression
        .exists(
          expression
            .selectFrom(tables.prohibition)
            .select(`${tables.prohibition}.id`)
            .whereRef(`${tables.prohibition}.${tables.roleActionColumn}`, "=", `${tables.roleAction}.id`),
        )
        .$castTo<boolean>()
        .as("prohibits"),
    ])
    .where("role_id", "in", ids([ban, ...roleIds.values()]))
    .where(tables.actionColumn, "in", [...actionWayIds.values()])
    .execute();
  const linkOf = (roleId: string, actionWayId: string) =>
    links.find((link) => link.role_id === roleId && link.action_way_id === actionWayId);
  // What each declared Role's link to each declared way should be: its effect, or none.
  const wanted: { roleId: string; actionWayId: string; effect: Effect | undefined }[] = [];
  for (const [action, actionWayId] of actionWayIds) {
    wanted.push({ roleId: ban, actionWayId, effect: banExcepted.has(`${action}:${way}`) ? undefined : "prohibition" });
    for (const [role, roleId] of roleIds)
      wanted.push({
        roleId,
        actionWayId,
        effect: permitted.get(role)?.has(`${action}:${way}`) ? "permission" : undefined,
      });
  }
  const unwanted = wanted.flatMap(({ roleId, actionWayId, effect }) => {
    const link = linkOf(roleId, actionWayId);
    return link && !effect ? [link.id] : [];
  });
  if (unwanted.length > 0) await transaction.deleteFrom(tables.roleAction).where("id", "in", unwanted).execute();
  const missing = wanted.filter(({ roleId, actionWayId, effect }) => effect && !linkOf(roleId, actionWayId));
  const made =
    missing.length === 0
      ? []
      : await transaction
          .insertInto(tables.roleAction)
          .values(
            missing.map(
              ({ roleId, actionWayId }) =>
                ({ role_id: roleId, [tables.actionColumn]: actionWayId }) as {
                  role_id: string;
                  action_create_id: string;
                },
            ),
          )
          .returning(["id", "role_id", `${tables.actionColumn} as action_way_id`])
          .execute();
  // Each wanted link's id and whether its effect is there, the other effect, or neither.
  const effects = wanted.flatMap(({ roleId, actionWayId, effect }) => {
    if (!effect) return [];
    const link = linkOf(roleId, actionWayId);
    const id = link?.id ?? made.find((row) => row.role_id === roleId && row.action_way_id === actionWayId)!.id;
    const [has, other] = effect === "permission" ? [link?.permits, link?.prohibits] : [link?.prohibits, link?.permits];
    return [{ id, effect, has: has === true, other: other === true }];
  });
  for (const effect of ["permission", "prohibition"] as const) {
    const [kept, other] =
      effect === "permission" ? [tables.permission, tables.prohibition] : [tables.prohibition, tables.permission];
    const wrong = effects.filter((link) => link.effect === effect && link.other).map(({ id }) => id);
    if (wrong.length > 0) await transaction.deleteFrom(other).where(tables.roleActionColumn, "in", wrong).execute();
    const lacking = effects.filter((link) => link.effect === effect && !link.has).map(({ id }) => id);
    if (lacking.length > 0)
      await transaction
        .insertInto(kept)
        .values(lacking.map((id) => ({ [tables.roleActionColumn]: id }) as { role_action_create_id: string }))
        .onConflict((conflict) => conflict.column(tables.roleActionColumn).doNothing())
        .execute();
  }
}

/**
 * Makes the Application closed or open as declared, from what the Application's read found: closed, its row in
 * `application_closed`, its entry Role (`role_entry`, with this identifier: made when missing, renamed back when
 * renamed) and that Role given to each of `members` lacking it (one read); open, no closed row, the entry Role and its
 * members kept for the next closing. Unchanged, it writes nothing.
 */
async function writeEntry(
  transaction: Kysely<AccountDatabase>,
  {
    application,
    closed,
    identifier,
    members,
  }: {
    application: {
      id: string;
      closed_id: string | null;
      entry_role_id: string | null;
      entry_role_identifier: string | null;
    };
    closed: boolean;
    identifier: string;
    members: readonly string[];
  },
): Promise<void> {
  if (!closed) {
    if (application.closed_id !== null)
      await transaction.deleteFrom("application_closed").where("id", "=", application.closed_id).execute();
    return;
  }
  if (application.closed_id === null)
    await transaction.insertInto("application_closed").values({ application_id: application.id }).execute();
  let entry = application.entry_role_id;
  if (entry === null) {
    entry = await findOrCreateRole(transaction, { applicationId: application.id, identifier });
    await transaction.insertInto("role_entry").values({ role_id: entry, application_id: application.id }).execute();
  } else if (application.entry_role_identifier !== identifier)
    await transaction.updateTable("role").set({ identifier }).where("id", "=", entry).execute();
  const held = await transaction
    .selectFrom("account_role")
    .select("account_id")
    .where("role_id", "=", entry)
    .where("account_id", "in", members)
    .execute();
  const lacking = [...new Set(members)].filter((member) => !held.some(({ account_id }) => account_id === member));
  if (lacking.length > 0)
    await transaction
      .insertInto("account_role")
      .values(lacking.map((accountId) => ({ account_id: accountId, role_id: entry })))
      .onConflict((conflict) => conflict.columns(["account_id", "role_id"]).doNothing())
      .execute();
}

/**
 * Sets up a sub-Application of an Application already set up (its parent: the one whose site people sign in on, the
 * domain's account site), once (running it again changes nothing): the Application, owned by the parent's owner, made
 * a sub-Application of it, so a person's sign-in there works here (`may`); its Actions and their ways; each declared
 * Role (`<rolePrefix>-index`, the Index Role, among them) permitting exactly the declared ways of the declared
 * Actions it lists; the Ban Role (`<rolePrefix>-ban`) prohibiting every declared way and given by the parent's Ban Punishment, so an account banned there
 * can't use it; every account given the Index Role (accounts made later get it on sign-up, `createAccount`); the
 * languages it speaks; the Communications it sends through the account site (`communications`, each declared by it
 * alone); and off production (`server.application.branch` not `index`) the preview accounts, made when
 * missing, with their Roles. Declared `closed` (not open yet: owner's decision, 2026-12-27), only the accounts its entry
 * Role (`<rolePrefix>-entry`) holds get in (`may` answers the others `closed`): it is given to the Application's
 * owner on every branch and to the preview accounts off production, never to accounts by themselves (the owner lets
 * others in through Roles, `addAccountRole` on `<rolePrefix>-entry`); declared open again, the entry Role and its
 * members stay for the next closing. Its `returnAddresses` (exact addresses and branch patterns) are added when
 * missing, never removed. Set up again unchanged, it only reads, in as many statements whatever it declares (an
 * application runs it at every server start). What it doesn't declare stays (Roles and Actions defined in Account Settings, accounts'
 * other Roles). A Role's identifier is unique across every Application, so its Index and Ban Roles carry its
 * `rolePrefix` (Index and Ban Roles it had under other identifiers, `index` and `ban` or as 0018 renamed them, are
 * renamed). It writes nothing when the declaration is wrong, and throws: a declared Role named as its Ban or entry Role
 * (`<rolePrefix>-ban`, `<rolePrefix>-entry`, set up by itself), a Role permitting an undeclared way, a
 * preview account given an undeclared Role, a Role identifier another Application has, a parent not set up, an
 * Application of another owner or of another parent.
 *
 * @example
 * await setUpSubApplication(server, {
 *   identifier: "luis-pires-decor-platform-web-application",
 *   parentIdentifier: "luis-pires-decor-web-application",
 *   rolePrefix: "platform",
 *   closed: true,
 *   actions: [{ identifier: "job", ways: { read: { requiresAuthentication: false } } }],
 *   roles: [{ identifier: "manufacturer", actions: { job: ["read"] } }],
 *   languages: ["pt"],
 *   previewAccounts: [{ name: "Manufacturer", identifier: "manufacturer", email: "administration+manufacturer@sharadox.com", roles: ["manufacturer"] }],
 * }); // { applicationId }
 */
export async function setUpSubApplication(
  server: AccountServer,
  declaration: SubApplicationSetUp,
): Promise<{ applicationId: string }> {
  const {
    identifier,
    parentIdentifier,
    actions,
    roles,
    languages = [],
    previewAccounts = [],
    communications = [],
    closed = false,
  } = declaration;
  checkDeclaration(declaration);
  const own = ownRoles(declaration);
  for (const language of languages)
    if (!(await addLanguage(server.database, { identifier: language })).added)
      throw new Error(`the Application "${identifier}" declares "${language}", which isn't a BCP 47 language`);
  const prepared = await inTransaction(server.database, async (transaction) => {
    const parent = await transaction
      .selectFrom("application")
      .select(["id", "owner_account_id"])
      .where(identifierIs("identifier", parentIdentifier))
      .executeTakeFirst();
    if (!parent) throw new Error(`the parent Application "${parentIdentifier}" is not set up`);
    await transaction
      .insertInto("application")
      .values({ identifier, owner_account_id: parent.owner_account_id })
      .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
      .execute();
    const application = await transaction
      .selectFrom("application")
      .leftJoin("sub_application", "sub_application.application_id", "application.id")
      .leftJoin("application_closed", "application_closed.application_id", "application.id")
      .leftJoin("role_entry", "role_entry.application_id", "application.id")
      .leftJoin("role as entry", "entry.id", "role_entry.role_id")
      .select([
        "application.id",
        "application.owner_account_id",
        "sub_application.parent_application_id",
        "application_closed.id as closed_id",
        "entry.id as entry_role_id",
        "entry.identifier as entry_role_identifier",
      ])
      .where(identifierIs("application.identifier", identifier))
      .executeTakeFirstOrThrow();
    if (application.owner_account_id !== parent.owner_account_id)
      throw new Error(`the Application "${identifier}" has another owner`);
    if (application.parent_application_id === null)
      await transaction
        .insertInto("sub_application")
        .values({ application_id: application.id, parent_application_id: parent.id })
        .execute();
    else if (application.parent_application_id !== parent.id)
      throw new Error(`the Application "${identifier}" is a sub-Application of another`);
    const actionIds = await writeActions(transaction, application.id, actions);
    await writeCommunications(transaction, application.id, communications);
    // A Ban Role set up before Role identifiers were unique everywhere: `ban`, or as 0018 renamed it.
    await transaction
      .updateTable("role")
      .set({ identifier: own.ban })
      .where("application_id", "=", application.id)
      .where(sql<boolean>`lower(identifier) in ('ban', lower(${`${identifier}-ban`.slice(0, 100)}))`)
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom("role as own").select("own.id").where(identifierIs("own.identifier", own.ban)))),
      )
      .execute();
    const ban = await findOrCreateRole(transaction, { applicationId: application.id, identifier: own.ban });
    const roleIds = new Map<string, string>([
      [own.index, await findOrCreateIndexRole(transaction, { applicationId: application.id, identifier: own.index })],
    ]);
    for (const role of roles)
      if (role.identifier.toLowerCase() !== own.index)
        roleIds.set(
          role.identifier.toLowerCase(),
          await findOrCreateRole(transaction, { applicationId: application.id, identifier: role.identifier }),
        );
    const permitted = new Map<string, Set<string>>(
      roles.map((role) => [
        role.identifier.toLowerCase(),
        new Set(
          Object.entries(role.actions).flatMap(([action, ways]) => ways.map((way) => `${action.toLowerCase()}:${way}`)),
        ),
      ]),
    );
    const banExcepted = new Set(
      (declaration.banExceptions ?? []).map(({ action, way }) => `${action.toLowerCase()}:${way}`),
    );
    for (const way of WAYS) {
      const actionWayIds = await writeActionWays(transaction, way, actions, actionIds);
      await writeRoleWays(transaction, way, { actionWayIds, ban, banExcepted, roleIds, permitted });
    }
    // The parent's Ban gives this Ban Role too.
    const banPunishment = await transaction
      .selectFrom("punishment")
      .select("id")
      .where("application_id", "=", parent.id)
      .where(identifierIs("identifier", BAN_PUNISHMENT))
      .executeTakeFirst();
    if (banPunishment)
      await transaction
        .insertInto("punishment_role")
        .values({ punishment_id: banPunishment.id, role_id: ban })
        .onConflict((conflict) => conflict.columns(["punishment_id", "role_id"]).doNothing())
        .execute();
    const index = roleIds.get(own.index)!;
    await transaction
      .insertInto("account_role")
      .columns(["account_id", "role_id"])
      .expression((expression) =>
        expression.selectFrom("account").select(["account.id", expression.val(index).as("role_id")]),
      )
      .onConflict((conflict) => conflict.columns(["account_id", "role_id"]).doNothing())
      .execute();
    const previewAccountIds: string[] = [];
    if (server.application.branch !== "index")
      for (const account of previewAccounts) {
        const accountId = await findOrCreatePreparedAccount(transaction, {
          keyring: server.keyring,
          account,
          what: `the preview account "${account.identifier}"`,
          applicationIdentifier: parentIdentifier,
        });
        previewAccountIds.push(accountId);
        for (const role of [own.index, ...account.roles])
          await transaction
            .insertInto("account_role")
            .values({ account_id: accountId, role_id: roleIds.get(role.toLowerCase())! })
            .onConflict((conflict) => conflict.columns(["account_id", "role_id"]).doNothing())
            .execute();
      }
    for (const address of declaration.returnAddresses ?? [])
      await addApplicationAddress(transaction, {
        actorAccountId: application.owner_account_id,
        applicationId: application.id,
        address,
      });
    await writeEntry(transaction, {
      application,
      closed,
      identifier: own.entry,
      members: [application.owner_account_id, ...previewAccountIds],
    });
    return { applicationId: application.id };
  });
  await setApplicationLanguages(server.database, { applicationId: prepared.applicationId, languages });
  return prepared;
}
