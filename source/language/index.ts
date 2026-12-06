/** The default language: every fallback, default and word of the account system is English. */
export const DEFAULT_LANGUAGE = "en";

/** The shape the database accepts (`account_language_identifier`): a BCP 47 language and its subtags, at most 35. */
const SHAPE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

/**
 * A language identifier in its canonical BCP 47 form (`PT-pt` → `pt-PT`), or undefined when it isn't one.
 *
 * @example
 * canonicalLanguage("PT-pt"); // "pt-PT"
 */
export function canonicalLanguage(identifier: string): string | undefined {
  if (identifier.length > 35 || !SHAPE.test(identifier)) return undefined;
  try {
    return Intl.getCanonicalLocales(identifier)[0];
  } catch {
    return undefined;
  }
}

/**
 * Whether a language identifier is BCP 47 (`en`, `pt-PT`), as the `language` table stores it.
 *
 * @example
 * isLanguageIdentifier("pt-PT"); // true
 */
export function isLanguageIdentifier(identifier: string): boolean {
  return canonicalLanguage(identifier) !== undefined;
}
