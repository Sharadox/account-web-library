import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";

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
  rules: Promise<Page<PublicRule>>;
  /** Reads the next page (a server action around `listRules`), as the list's end scrolls near. */
  readRulePage: PageRead<PublicRule>;
  /** The Application's words for its Rule identifiers. */
  words: IdentifierWords;
}
