import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";
import type { RulePenalty } from "@sharadox/account-web-library/penalty-description/type";

/** A public Rule and its Penalty. */
export interface PublicRule {
  id: string;
  key: string;
  ban: RulePenalty;
}

export interface RuleListProperties {
  locale: AccountLocale;
  /** The Application whose Rules these are (its words are looked up as `"<application key>.<rule key>"`). */
  applicationKey: string;
  /** The Rules (`listRules`), on their way: not awaited, the list shows at once. */
  rules: Promise<PublicRule[]>;
  /** The Application's words for its Rule keys. */
  words: KeyWords;
}
