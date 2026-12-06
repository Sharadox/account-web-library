import type { Kysely } from "kysely";
import { migrateProtection } from "@sharadox/protection-web-library/protection-migration";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountPreparation, PreparedAccount } from "@sharadox/account-web-library/account-preparation/type";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createAccount } from "@sharadox/account-web-library/account-creation";
import { migrateAccount } from "@sharadox/account-web-library/account-migration";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { defineRule, deleteRule, listRules } from "@sharadox/account-web-library/rule";

/** The account whose Contact is the Email, made when missing; throws with `what` when it can't be. */
const accountByEmail = async (
  database: Kysely<AccountDatabase>,
  { name, identifier, email }: PreparedAccount,
  what: string,
): Promise<string> => {
  const { contactId } = await findOrCreateEmailContact(database, email);
  const existing = await database
    .selectFrom("account_contact")
    .select("account_id")
    .where("contact_id", "=", contactId)
    .executeTakeFirst();
  if (existing) return existing.account_id;
  const created = await createAccount(database, { name, identifier, contactId });
  if (!created.created) throw new Error(`${what} can't be made: ${created.reason}`);
  return created.accountId;
};

/**
 * Brings the account system up to date when the server starts: the tables (forward-only migrations, behind a lock),
 * then, once the owner is configured, the owner's account (made the first time, its Email as its Contact), the
 * site's own Application owned by it (`setUpAccountApplication`), its public Rules (one left out is deleted), and on
 * a development branch only the test accounts for previews (production, `index`, gets only the owner). Running it
 * again changes nothing. Anything that can't be set up throws, so a deployment never runs half set up.
 *
 * @example
 * await prepareAccountSystem(server, { owner: { name, identifier, email }, rules, previewAccounts });
 */
export async function prepareAccountSystem(
  server: AccountServer,
  { owner, rules, previewAccounts = [] }: AccountPreparation,
): Promise<{ ownerAccountId: string; applicationId: string } | null> {
  await migrateProtection(server.database);
  await migrateAccount(server.database);
  if (!owner) return null;
  const { database } = server;
  const ownerAccountId = await accountByEmail(database, owner, "the owner's account");
  const { applicationId } = await setUpAccountApplication(server, { ownerAccountId });
  if (!(await ownedApplication(database, { accountId: ownerAccountId, applicationId })))
    throw new Error(`the Application "${server.application.identifier}" has another owner`);
  const actor = { actorAccountId: ownerAccountId, applicationId };
  for (const { identifier, punishments } of rules) {
    const defined = await defineRule(database, { ...actor, identifier, punishments });
    if (!defined.defined) throw new Error(`the Rule "${identifier}" can't be defined: ${defined.reason}`);
  }
  const kept = new Set(rules.map(({ identifier }) => identifier.toLowerCase()));
  for (const { identifier } of await listRules(database, { applicationId }))
    if (!kept.has(identifier.toLowerCase())) await deleteRule(database, { ...actor, identifier });
  if (server.application.branch !== "index")
    for (const account of previewAccounts)
      await accountByEmail(database, account, `the preview account "${account.identifier}"`);
  return { ownerAccountId, applicationId };
}
