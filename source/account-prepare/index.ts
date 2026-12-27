import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountPrepare } from "@sharadox/account-web-library/account-prepare/type";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { findOrCreatePreparedAccount } from "@sharadox/account-web-library/prepared-account";
import { defineRule, deleteRule, listRules } from "@sharadox/account-web-library/rule";
import { readEveryPage } from "@sharadox/account-web-library/page";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";

/**
 * Sets the account system up when the server starts, on tables already up to date (it never migrates: the deploy runs
 * `migrateAccountSystem` first; on tables behind the code it fails). Once the owner is configured: the owner's account
 * (made the first time, its Email as its Contact), the
 * site's own Application owned by it (`setUpAccountApplication`), its public Rules (one left out is deleted), and on
 * a development branch only the test accounts for previews (production, `index`, gets only the owner), and the
 * sub-Applications it hosts the sign-in of (`setUpSubApplication`: so a reset's seed brings back their Roles and
 * test accounts too). Running it
 * again changes nothing. Anything that can't be set up throws, so a deployment never runs half set up.
 *
 * @example
 * await prepareAccountSystem(server, { owner: { name, identifier, email }, rules, previewAccounts });
 */
export async function prepareAccountSystem(
  server: AccountServer,
  { owner, rules, previewAccounts = [], subApplications = [] }: AccountPrepare,
): Promise<{ ownerAccountId: string; applicationId: string } | null> {
  if (!owner) return null;
  const { database } = server;
  const ownerAccountId = await findOrCreatePreparedAccount(database, {
    keyring: server.keyring,
    account: owner,
    what: "the owner's account",
  });
  const { applicationId } = await setUpAccountApplication(server, { ownerAccountId });
  if (!(await ownedApplication(database, { accountId: ownerAccountId, applicationId })))
    throw new Error(`the Application "${server.application.identifier}" has another owner`);
  const actor = { actorAccountId: ownerAccountId, applicationId };
  for (const { identifier, punishments } of rules) {
    const defined = await defineRule(database, { ...actor, identifier, punishments });
    if (!defined.defined) throw new Error(`the Rule "${identifier}" can't be defined: ${defined.reason}`);
  }
  const kept = new Set(rules.map(({ identifier }) => identifier.toLowerCase()));
  for (const { identifier } of await readEveryPage((page) => listRules(database, { applicationId, ...page })))
    if (!kept.has(identifier.toLowerCase())) await deleteRule(database, { ...actor, identifier });
  if (server.application.branch !== "index")
    for (const account of previewAccounts)
      await findOrCreatePreparedAccount(database, {
        keyring: server.keyring,
        account,
        what: `the preview account "${account.identifier}"`,
        applicationIdentifier: server.application.identifier,
      });
  for (const subApplication of subApplications) await setUpSubApplication(server, subApplication);
  return { ownerAccountId, applicationId };
}
