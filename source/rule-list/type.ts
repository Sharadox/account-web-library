import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";

/** A public Rule and its Punishment. */
export interface PublicRule {
  id: string;
  identifier: string;
  punishments: RulePunishment[];
}

export interface RuleListProperties {
  locale: AccountLocale;
  /** The Application whose Rules these are (its words are looked up as `"<application identifier>.<rule identifier>"`). */
  applicationIdentifier: string;
  /** The Rules (`listRules`), on their way: not awaited, the list shows at once. */
  rules: Promise<PublicRule[]>;
  /** The Application's words for its Rule identifiers. */
  words: IdentifierWords;
}
