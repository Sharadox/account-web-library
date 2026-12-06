import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { RulePenalty } from "@sharadox/account-web-library/penalty-description/type";

/**
 * A Rule's Penalty in the reader's language: "No Ban", "Permanent Ban", or a Ban's length in whole days, else in
 * hours (rounded up).
 *
 * @example
 * describePenalty({ seconds: 604_800 }, "en"); // "Ban for 7 days"
 */
export function describePenalty(ban: RulePenalty, locale: AccountLocale): string {
  const words = ACCOUNT_WORDS.rules;
  if (ban === null) return say(words.noBan, locale);
  if (ban.seconds === null) return say(words.permanentBan, locale);
  const days = ban.seconds % 86_400 === 0;
  const count = days ? ban.seconds / 86_400 : Math.max(1, Math.ceil(ban.seconds / 3_600));
  const unit = days ? (count === 1 ? words.day : words.days) : count === 1 ? words.hour : words.hours;
  return `${say(words.banFor, locale)} ${count} ${say(unit, locale)}`;
}
