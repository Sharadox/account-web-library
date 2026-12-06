import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";

/** One Punishment in words: a permanent Ban, or a Ban's length in whole days, else in hours (rounded up). */
const describe = ({ seconds }: RulePunishment, locale: AccountLocale) => {
  const words = ACCOUNT_WORDS.rules;
  if (seconds === null) return say(words.permanentBan, locale);
  const days = seconds % 86_400 === 0;
  const count = days ? seconds / 86_400 : Math.max(1, Math.ceil(seconds / 3_600));
  const unit = days ? (count === 1 ? words.day : words.days) : count === 1 ? words.hour : words.hours;
  return `${say(words.banFor, locale)} ${count} ${say(unit, locale)}`;
};

/**
 * The Punishments a Rule carries, in the reader's language: "No Punishment", or each one ("Permanent Ban", "Ban for 7
 * days") joined by " · ".
 *
 * @example
 * describePunishments([{ type: "ban", seconds: 604_800 }], "en"); // "Ban for 7 days"
 */
export function describePunishments(punishments: RulePunishment[], locale: AccountLocale): string {
  if (punishments.length === 0) return say(ACCOUNT_WORDS.rules.noPunishment, locale);
  return punishments.map((punishment) => describe(punishment, locale)).join(" · ");
}
