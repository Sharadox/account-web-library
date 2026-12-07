import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";

/** The words under a name, exactly or else without regard to case (identifiers are unique without regard to case). */
const lookUp = (words: IdentifierWords, name: string): string | undefined => {
  if (words[name] !== undefined) return words[name];
  const lower = name.toLowerCase();
  return Object.entries(words).find(([entry]) => entry.toLowerCase() === lower)?.[1];
};

/**
 * The words of an identifier (the database keeps no display text, only identifiers): `"<application
 * identifier>.<identifier>"` first, then `"<identifier>"`, each without regard to case, else the identifier itself
 * (never blank).
 *
 * @example
 * identifierWord({ "shop.order-refund": "Refund an Order" }, "order-refund", "shop"); // "Refund an Order"
 */
export function identifierWord(words: IdentifierWords, identifier: string, applicationIdentifier?: string): string {
  return (
    (applicationIdentifier !== undefined ? lookUp(words, `${applicationIdentifier}.${identifier}`) : undefined) ??
    lookUp(words, identifier) ??
    identifier
  );
}

/**
 * The words of the account system's own identifiers (its Actions, Communications and Punishments; Roles share identifiers with
 * Punishments, so their words are apart, in `ACCOUNT_WORDS.role`) in the
 * reader's language, English or Portuguese, to merge with an Application's; with an Application identifier, each
 * prefixed by it (`"<application identifier>.<identifier>"`).
 *
 * @example
 * const words = { ...accountIdentifierWords("en", "luis-pires-decor"), ...siteWords };
 */
export function accountIdentifierWords(locale: AccountLocale, applicationIdentifier?: string): IdentifierWords {
  const prefix = applicationIdentifier === undefined ? "" : `${applicationIdentifier}.`;
  return Object.fromEntries(
    [
      ...Object.entries(ACCOUNT_WORDS.action),
      ...Object.entries(ACCOUNT_WORDS.communicationIdentifier),
      ...Object.entries(ACCOUNT_WORDS.punishment),
    ].map(([identifier, words]) => [`${prefix}${identifier}`, say(words, locale)]),
  );
}
