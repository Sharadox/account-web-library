import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";

/**
 * The words of a key: `"<application key>.<key>"` first, then `"<key>"`, else the key itself (never blank).
 *
 * @example
 * keyWord({ "shop.order-refund": "Refund an Order" }, "order-refund", "shop"); // "Refund an Order"
 */
export function keyWord(words: KeyWords, key: string, applicationKey?: string): string {
  return (applicationKey !== undefined ? words[`${applicationKey}.${key}`] : undefined) ?? words[key] ?? key;
}

/**
 * The words of the account system's own keys (its Actions and Communications) in the reader's language, to merge
 * with an Application's; with an Application key, each prefixed by it (`"<application key>.<key>"`).
 *
 * @example
 * const words = { ...accountKeyWords("en", "luis-pires-decor"), ...siteWords };
 */
export function accountKeyWords(locale: AccountLocale, applicationKey?: string): KeyWords {
  const prefix = applicationKey === undefined ? "" : `${applicationKey}.`;
  return Object.fromEntries(
    [...Object.entries(ACCOUNT_WORDS.action), ...Object.entries(ACCOUNT_WORDS.communicationKey)].map(([key, words]) => [
      `${prefix}${key}`,
      say(words, locale),
    ]),
  );
}
