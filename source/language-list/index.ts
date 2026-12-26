import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { LanguageRow } from "@sharadox/account-web-library/language-list/type";
import { DEFAULT_LANGUAGE, languageIdentifier } from "@sharadox/account-web-library/language";

/**
 * Every language the account system has (the `language` table's rows, by identifier): English first, then the others
 * in order. Any of them can be spoken by an Application and chosen by an account.
 *
 * @example
 * await listLanguages(database); // ["en", "pt"]
 */
export async function listLanguages(database: Kysely<AccountDatabase>): Promise<string[]> {
  const rows = await database.selectFrom("language").select("identifier").orderBy("identifier").execute();
  const identifiers = rows.map(({ identifier }) => identifier);
  return [DEFAULT_LANGUAGE, ...identifiers.filter((identifier) => identifier !== DEFAULT_LANGUAGE)];
}

/**
 * The row of the language a BCP 47 identifier stands for (without regard to case): itself, else its base language
 * (`pt-PT` → `pt`); undefined when the account system has neither.
 *
 * @example
 * await findLanguage(database, "pt-PT"); // { id, identifier: "pt" }
 */
export async function findLanguage(
  database: Kysely<AccountDatabase>,
  requested: string,
): Promise<LanguageRow | undefined> {
  const identifier = languageIdentifier(requested);
  if (identifier === undefined) return undefined;
  const candidates = [...new Set([identifier, identifier.split("-")[0]!])];
  const rows = await database
    .selectFrom("language")
    .select(["id", "identifier"])
    .where("identifier", "in", candidates)
    .execute();
  return candidates
    .map((candidate) => rows.find((row) => row.identifier === candidate))
    .find((row) => row !== undefined);
}
