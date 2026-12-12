import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  ApplicationLanguageSet,
  ApplicationLanguageSetting,
} from "@sharadox/account-web-library/application-language/type";
import type { LanguageRow } from "@sharadox/account-web-library/language-list/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { DEFAULT_LANGUAGE } from "@sharadox/account-web-library/language";
import { findLanguage } from "@sharadox/account-web-library/language-list";

/** English first, then the others in order. */
const ordered = (languages: string[]) => [
  DEFAULT_LANGUAGE,
  ...languages.filter((language) => language !== DEFAULT_LANGUAGE).sort(),
];

/**
 * The languages an Application speaks (its `application_language` rows): always English, first, then the others in
 * order.
 *
 * @example
 * await listApplicationLanguages(database, { applicationId }); // ["en", "pt"]
 */
export async function listApplicationLanguages(
  database: Kysely<AccountDatabase>,
  { applicationId }: { applicationId: string },
): Promise<string[]> {
  const rows = await database
    .selectFrom("application_language")
    .innerJoin("language", "language.id", "application_language.language_id")
    .select("language.identifier")
    .where("application_language.application_id", "=", applicationId)
    .execute();
  return ordered(rows.map(({ identifier }) => identifier));
}

/**
 * Declares the languages an Application speaks (any the account system has, `listLanguages`, by BCP 47 identifier, a
 * region it hasn't standing for its base language; English always, so it needn't be listed), replacing what it
 * declared before: an `application_language` row each. A language the account system hasn't is refused
 * (`language-invalid`), changing nothing. Accounts that chose a language it no longer speaks are written to in English.
 *
 * @example
 * await setApplicationLanguages(database, { applicationId, languages: ["pt"] }); // { set: true, languages: ["en", "pt"] }
 */
export async function setApplicationLanguages(
  database: Kysely<AccountDatabase>,
  { applicationId, languages }: { applicationId: string; languages: readonly string[] },
): Promise<ApplicationLanguageSetting> {
  const found = await Promise.all(languages.map((language) => findLanguage(database, language)));
  if (found.some((row) => row === undefined)) return { set: false, reason: "language-invalid" };
  const english = await findLanguage(database, DEFAULT_LANGUAGE);
  // English (always there: the database keeps it) first, each language once.
  const rows = [english!, ...(found as LanguageRow[])].filter(
    (row, index, all) => all.findIndex((other) => other.id === row.id) === index,
  );
  const ids = rows.map(({ id }) => id);
  await inTransaction(database, async (transaction) => {
    await transaction
      .deleteFrom("application_language")
      .where("application_id", "=", applicationId)
      .where("language_id", "not in", ids)
      .execute();
    await transaction
      .insertInto("application_language")
      .values(ids.map((id) => ({ application_id: applicationId, language_id: id })))
      .onConflict((conflict) => conflict.columns(["application_id", "language_id"]).doNothing())
      .execute();
  });
  return { set: true, languages: ordered(rows.map(({ identifier }) => identifier)) };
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
