import type { AccountLanguageSet, AccountLanguageReading } from "@sharadox/account-web-library/account-language/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { listApplicationLanguages } from "@sharadox/account-web-library/application-language";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  languageFallbacks,
  languageTable,
  resolveLanguage,
} from "@sharadox/account-web-library/language";
import type { StoredLanguage } from "@sharadox/account-web-library/language/type";

/**
 * The languages the server's own Application speaks (`server.application.languages`, stored by
 * `setUpAccountApplication`): English first, then the others. Only English while it isn't set up.
 *
 * @example
 * await serverLanguages(server); // ["en", "pt"]
 */
export async function serverLanguages(server: AccountServer): Promise<string[]> {
  const application = await server.database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", server.application.identifier))
    .executeTakeFirst();
  return application
    ? listApplicationLanguages(server.database, { applicationId: application.id })
    : [DEFAULT_LANGUAGE];
}

/**
 * The language to write in: the one asked for when the server's Application speaks it (without regard to case), else
 * its base language when it speaks that (`pt-PT` → `pt`), else English.
 *
 * @example
 * await supportedLanguage(server, "pt-PT"); // "pt" when the Application speaks Portuguese, else "en"
 */
export async function supportedLanguage(server: AccountServer, requested?: string): Promise<string> {
  return resolveLanguage(await serverLanguages(server), requested);
}

/**
 * An account's language: the one it chose (null: none) and the one it is written to in (the chosen one when the
 * server's Application speaks it, else English).
 *
 * @example
 * await readAccountLanguage(server, { accountId }); // { chosen: "pt", language: "pt" }
 */
export async function readAccountLanguage(
  server: AccountServer,
  { accountId }: { accountId: string },
): Promise<AccountLanguageReading> {
  let chosen: StoredLanguage | null = null;
  for (const language of LANGUAGES) {
    const row = await server.database
      .selectFrom(languageTable("account", language))
      .select("id")
      .where("account_id", "=", accountId)
      .executeTakeFirst();
    if (row) chosen = language;
  }
  return { chosen, language: chosen === null ? DEFAULT_LANGUAGE : await supportedLanguage(server, chosen) };
}

/**
 * The language every Email and Communication to an account is written in (see `readAccountLanguage`).
 *
 * @example
 * await server.emailChannel.notify({ address, language: await accountLanguage(server, { accountId }), notice });
 */
export async function accountLanguage(server: AccountServer, { accountId }: { accountId: string }): Promise<string> {
  return (await readAccountLanguage(server, { accountId })).language;
}

/**
 * Chooses an account's one language, among those the server's Application speaks (set at Create Account from the
 * language the person was using, changed on the Account page).
 *
 * @example
 * await setAccountLanguage(server, { accountId, language: "pt" }); // { changed: true }
 */
export async function setAccountLanguage(
  server: AccountServer,
  { accountId, language }: { accountId: string; language: string },
): Promise<AccountLanguageSet> {
  const languages = await serverLanguages(server);
  const spoken = languageFallbacks(language)
    .filter((candidate) => candidate !== DEFAULT_LANGUAGE || language.toLowerCase().split("-")[0] === DEFAULT_LANGUAGE)
    .map((candidate) => languages.find((one) => one.toLowerCase() === candidate.toLowerCase()))
    .find((one) => one !== undefined);
  if (spoken === undefined) return { changed: false, reason: "language-unsupported" };
  // At most one language per account: the others' rows go in the same transaction.
  await inTransaction(server.database, async (transaction) => {
    for (const other of LANGUAGES.filter((one) => one !== spoken))
      await transaction.deleteFrom(languageTable("account", other)).where("account_id", "=", accountId).execute();
    await transaction
      .insertInto(languageTable("account", spoken as StoredLanguage))
      .values({ account_id: accountId })
      .onConflict((conflict) => conflict.column("account_id").doNothing())
      .execute();
  });
  return { changed: true };
}

/**
 * The language to write to a Contact in: its account's (see `accountLanguage`) when it has one, else the one asked
 * for (the language the person is using) when the server's Application speaks it, else English.
 *
 * @example
 * const language = await contactLanguage(server, { contactId, requested: "pt-PT" });
 */
export async function contactLanguage(
  server: AccountServer,
  { contactId, requested }: { contactId: string; requested?: string },
): Promise<string> {
  const owner = await server.database
    .selectFrom("account_contact")
    .select("account_id")
    .where("contact_id", "=", contactId)
    .executeTakeFirst();
  return owner ? accountLanguage(server, { accountId: owner.account_id }) : supportedLanguage(server, requested);
}
