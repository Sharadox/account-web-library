import type { StoredLanguage } from "@sharadox/account-web-library/language/type";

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

/**
 * The languages to try for a requested one, in order: the tag itself (canonical), its base language, then English
 * (`pt-PT` → `pt` → `en`). Only English when nothing, or no language, was asked for.
 *
 * @example
 * languageFallbacks("pt-PT"); // ["pt-PT", "pt", "en"]
 */
export function languageFallbacks(requested?: string): string[] {
  const canonical = requested === undefined ? undefined : canonicalLanguage(requested);
  if (canonical === undefined) return [DEFAULT_LANGUAGE];
  const base = canonical.split("-")[0]!;
  return [...new Set([canonical, base, DEFAULT_LANGUAGE])];
}

/**
 * The first of a requested language's fallbacks (`languageFallbacks`) that a list of languages has (without regard to
 * case, spelled as the list spells it), else English.
 *
 * @example
 * resolveLanguage(["en", "pt"], "pt-PT"); // "pt"
 */
export function resolveLanguage(languages: readonly string[], requested?: string): string {
  for (const candidate of languageFallbacks(requested)) {
    const found = languages.find((language) => language.toLowerCase() === candidate.toLowerCase());
    if (found !== undefined) return found;
  }
  return DEFAULT_LANGUAGE;
}

/** The region a language without one is formatted with, where a region can't be avoided. */
const FORMATTING_REGION: Readonly<Record<string, string>> = { en: "en-US", pt: "pt-PT" };

/**
 * The locale to format dates and numbers in (and for og:locale), where a region can't be avoided: Portugal's
 * Portuguese for `pt`, American English for `en`; a language with a region, or another one, as it is.
 *
 * @example
 * formattingLocale("pt"); // "pt-PT"
 */
export function formattingLocale(language: string): string {
  return FORMATTING_REGION[language.toLowerCase()] ?? language;
}

/** The languages the account system stores, each with tables of its own (`account_language_english`…). */
export const LANGUAGES: readonly StoredLanguage[] = ["en", "pt"];

/** The word naming each stored language's tables. */
const TABLE_WORD: Readonly<Record<StoredLanguage, string>> = { en: "english", pt: "portuguese" };

/**
 * The stored language a BCP 47 identifier stands for (itself or its base language, without regard to case), or
 * undefined when it is neither English nor Portuguese.
 *
 * @example
 * storedLanguage("pt-PT"); // "pt"
 */
export function storedLanguage(identifier: string): StoredLanguage | undefined {
  const canonical = canonicalLanguage(identifier);
  const base = canonical?.split("-")[0];
  return LANGUAGES.find((language) => language === base);
}

/**
 * The table holding a stored language's rows for accounts (the one each chose) or Applications (those each speaks).
 *
 * @example
 * languageTable("account", "pt"); // "account_language_portuguese"
 */
export function languageTable<Owner extends "account" | "application">(
  owner: Owner,
  language: StoredLanguage,
): `${Owner}_language_${"english" | "portuguese"}` {
  return `${owner}_language_${TABLE_WORD[language]}` as `${Owner}_language_${"english" | "portuguese"}`;
}
