import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";

/** Moved to `@sharadox/interface-web-library/identifier-words`, re-exported here so nothing breaks. */
export { identifierWord } from "@sharadox/interface-web-library/identifier-words";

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
