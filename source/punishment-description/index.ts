import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";

/** A Punishment's name: what `name` gives (the Application's words), else the words of `ban`, else its identifier. */
const punishmentName = (identifier: string, locale: AccountLocale, name?: (identifier: string) => string | undefined) =>
  name?.(identifier) ?? (identifier.toLowerCase() === "ban" ? say(ACCOUNT_WORDS.rules.ban, locale) : identifier);

/**
 * A Punishment's name in the reader's language: the Application's words for it (`"<application>.<identifier>"` or
 * `"<identifier>"`), else the account system's (`ban`), else its identifier.
 *
 * @example
 * punishmentWord({}, "ban", "pt", "shop"); // "Banimento"
 */
export function punishmentWord(
  words: IdentifierWords,
  identifier: string,
  locale: AccountLocale,
  applicationIdentifier?: string,
): string {
  return punishmentName(identifier, locale, (key) => {
    const word = identifierWord(words, key, applicationIdentifier);
    return word === key ? undefined : word;
  });
}

/** One Punishment in words: permanent, or its length in whole days, else in hours (rounded up). */
const describe = (
  { identifier, seconds }: RulePunishment,
  locale: AccountLocale,
  name?: (identifier: string) => string | undefined,
) => {
  const words = ACCOUNT_WORDS.rules;
  const punishment = punishmentName(identifier, locale, name);
  if (seconds === null) return say(words.permanent, locale).replace("{punishment}", punishment);
  const days = seconds % 86_400 === 0;
  const count = days ? seconds / 86_400 : Math.max(1, Math.ceil(seconds / 3_600));
  const unit = days ? (count === 1 ? words.day : words.days) : count === 1 ? words.hour : words.hours;
  return `${say(words.lasting, locale).replace("{punishment}", punishment)} ${count} ${say(unit, locale)}`;
};

/**
 * The Punishments a Rule carries, in the reader's language: "No Punishment", or each one ("Permanent Ban", "Ban for 7
 * days") joined by " · ". A Punishment other than `ban` is named by `name` (the Application's words for it), else by
 * its identifier.
 *
 * @example
 * describePunishments([{ identifier: "ban", seconds: 604_800 }], "en"); // "Ban for 7 days"
 * describePunishments([{ identifier: "mute", seconds: null }], "en", (identifier) => words[identifier]); // "Permanent Mute"
 */
export function describePunishments(
  punishments: RulePunishment[],
  locale: AccountLocale,
  name?: (identifier: string) => string | undefined,
): string {
  if (punishments.length === 0) return say(ACCOUNT_WORDS.rules.noPunishment, locale);
  return punishments.map((punishment) => describe(punishment, locale, name)).join(" · ");
}
