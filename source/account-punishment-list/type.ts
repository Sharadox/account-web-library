import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** An issued Punishment in force on the account, as its Punishments page shows it (`ActiveIssuedPunishment`, ISO dates). */
export interface AccountPunishmentView {
  issuedPunishmentId: string;
  applicationIdentifier: string;
  /** The Punishment (its words come from `words`, then the library's). */
  punishmentIdentifier: string;
  /** The Rule broken (its words come from `words`). */
  ruleIdentifier: string;
  /** Null: permanent. */
  endsAt: string | null;
  /** How many Punishment Reviews were asked for already. */
  reviewCount: number;
}

export interface AccountPunishmentListProperties {
  locale: AccountLocale;
  /** The account's issued Punishments in force, on their way (not awaited: the list shows at once). */
  punishments: Promise<AccountPunishmentView[]>;
  /** The Applications' words for their Rules and Punishments (`"<application identifier>.<identifier>"` or `"<identifier>"`). */
  words: IdentifierWords;
  /** The server action around `requestPunishmentReview`. */
  requestPunishmentReview: (request: { issuedPunishmentId: string; statement: string }) => Promise<ScreenAnswer>;
}
