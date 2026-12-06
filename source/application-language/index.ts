import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  ApplicationLanguageChange,
  ApplicationLanguageSetting,
} from "@sharadox/account-web-library/application-language/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { kindId } from "@sharadox/account-web-library/kind";
import { canonicalLanguage, DEFAULT_LANGUAGE } from "@sharadox/account-web-library/language";

/** English first, then the others in order. */
const ordered = (languages: string[]) => [
  DEFAULT_LANGUAGE,
  ...languages.filter((language) => language !== DEFAULT_LANGUAGE).sort(),
];

/**
 * The languages an Application speaks (`application_language` rows): always English, first, then the others in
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
 * Declares the languages an Application speaks (BCP 47; English always, so it needn't be listed), replacing what it
 * declared before; a language not seen before becomes a row of `language`. Accounts that chose a language it no longer
 * speaks are written to in English.
 *
 * @example
 * await setApplicationLanguages(database, { applicationId, languages: ["pt"] }); // { set: true, languages: ["en", "pt"] }
 */
export async function setApplicationLanguages(
  database: Kysely<AccountDatabase>,
  { applicationId, languages }: { applicationId: string; languages: readonly string[] },
): Promise<ApplicationLanguageSetting> {
  const canonical = languages.map(canonicalLanguage);
  if (canonical.some((language) => language === undefined)) return { set: false, reason: "language-invalid" };
  const spoken = ordered([...new Set(canonical as string[])]);
  const languageIds = [];
  for (const language of spoken) languageIds.push(await kindId(database, "language", language));
  await database
    .deleteFrom("application_language")
    .where("application_id", "=", applicationId)
    .where("language_id", "not in", languageIds)
    .execute();
  await database
    .insertInto("application_language")
    .values(languageIds.map((languageId) => ({ application_id: applicationId, language_id: languageId })))
    .onConflict((conflict) => conflict.columns(["application_id", "language_id"]).doNothing())
    .execute();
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
 * await changeApplicationLanguages(database, { actorAccountId, applicationId, languages: ["pt"] });
 */
export async function changeApplicationLanguages(
  database: Kysely<AccountDatabase>,
  {
    actorAccountId,
    applicationId,
    languages,
  }: { actorAccountId: string; applicationId: string; languages: readonly string[] },
): Promise<ApplicationLanguageChange> {
  const owned = await ownedApplication(database, { accountId: actorAccountId, applicationId });
  if (!owned) return { set: false, reason: "application-owner" };
  return setApplicationLanguages(database, { applicationId, languages });
}
