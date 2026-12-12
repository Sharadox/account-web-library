import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { LanguageAdd } from "@sharadox/account-web-library/language-add/type";
import { identifierConflict } from "@sharadox/account-web-library/identifier-match";
import { languageIdentifier } from "@sharadox/account-web-library/language";

/**
 * Adds a language to the account system: one more row of the `language` table, by its BCP 47 identifier in lowercase
 * (already there: nothing changes). No display text is stored: its name comes from the site's translations, so a
 * language is added by the code that brings them (`setUpAccountApplication` adds every language its Application
 * declares), never by an Application's owner.
 *
 * @example
 * await addLanguage(database, { identifier: "fr" }); // { added: true, identifier: "fr" }
 */
export async function addLanguage(
  database: Kysely<AccountDatabase>,
  { identifier }: { identifier: string },
): Promise<LanguageAdd> {
  const stored = languageIdentifier(identifier);
  if (stored === undefined) return { added: false, reason: "language-invalid" };
  await database
    .insertInto("language")
    .values({ identifier: stored })
    .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
    .execute();
  return { added: true, identifier: stored };
}
