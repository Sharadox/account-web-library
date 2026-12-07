import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  ApplicationLanguageSet,
  ApplicationLanguageSetting,
} from "@sharadox/account-web-library/application-language/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { DEFAULT_LANGUAGE, LANGUAGES, languageTable, storedLanguage } from "@sharadox/account-web-library/language";

/** English first, then the others in order. */
const ordered = (languages: string[]) => [
  DEFAULT_LANGUAGE,
  ...languages.filter((language) => language !== DEFAULT_LANGUAGE).sort(),
];

/**
 * The languages an Application speaks (its rows in `application_language_english` and
 * `application_language_portuguese`): always English, first, then the others in order.
 *
 * @example
 * await listApplicationLanguages(database, { applicationId }); // ["en", "pt"]
 */
export async function listApplicationLanguages(
  database: Kysely<AccountDatabase>,
  { applicationId }: { applicationId: string },
): Promise<string[]> {
  const spoken = [];
  for (const language of LANGUAGES) {
    const row = await database
      .selectFrom(languageTable("application", language))
      .select("id")
      .where("application_id", "=", applicationId)
      .executeTakeFirst();
    if (row) spoken.push(language);
  }
  return ordered(spoken);
}

/**
 * Declares the languages an Application speaks (English and Portuguese, by BCP 47 identifier, a region standing for
 * its base language; English always, so it needn't be listed), replacing what it declared before: a row in each
 * language's table. Any other language is refused (`language-invalid`), changing nothing. Accounts that chose a
 * language it no longer speaks are written to in English.
 *
 * @example
 * await setApplicationLanguages(database, { applicationId, languages: ["pt"] }); // { set: true, languages: ["en", "pt"] }
 */
export async function setApplicationLanguages(
  database: Kysely<AccountDatabase>,
  { applicationId, languages }: { applicationId: string; languages: readonly string[] },
): Promise<ApplicationLanguageSetting> {
  const stored = languages.map(storedLanguage);
  if (stored.some((language) => language === undefined)) return { set: false, reason: "language-invalid" };
  const spoken = ordered([...new Set(stored as string[])]);
  await inTransaction(database, async (transaction) => {
    for (const language of LANGUAGES) {
      const table = languageTable("application", language);
      if (spoken.includes(language))
        await transaction
          .insertInto(table)
          .values({ application_id: applicationId })
          .onConflict((conflict) => conflict.column("application_id").doNothing())
          .execute();
      else await transaction.deleteFrom(table).where("application_id", "=", applicationId).execute();
    }
  });
  return { set: true, languages: spoken };
}

/**
 * The languages of an Application its owner reads (`listApplicationLanguages`); undefined for anyone else.
 *
 * @example
 * await readApplicationLanguages(database, { actorAccountId, applicationId }); // ["en", "pt"]
 */
export async function readApplicationLanguages(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId }: { actorAccountId: string; applicationId: string },
): Promise<string[] | undefined> {
  const owned = await ownedApplication(database, { accountId: actorAccountId, applicationId });
  return owned ? listApplicationLanguages(database, { applicationId }) : undefined;
}

/**
 * Declares the languages an Application speaks (`setApplicationLanguages`), by its owner only.
 *
 * @example
 * await setOwnedApplicationLanguages(database, { actorAccountId, applicationId, languages: ["pt"] });
 */
export async function setOwnedApplicationLanguages(
  database: Kysely<AccountDatabase>,
  {
    actorAccountId,
    applicationId,
    languages,
  }: { actorAccountId: string; applicationId: string; languages: readonly string[] },
): Promise<ApplicationLanguageSet> {
  const owned = await ownedApplication(database, { accountId: actorAccountId, applicationId });
  if (!owned) return { set: false, reason: "application-owner" };
  return setApplicationLanguages(database, { applicationId, languages });
}
