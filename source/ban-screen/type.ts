import type { ReactNode } from "react";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** An issued Punishment in force, as the Ban screen shows it (`ActiveIssuedPunishment` with ISO dates). */
export interface BanPunishment {
  issuedPunishmentId: string;
  applicationIdentifier: string;
  /** The Punishment (`ban`). */
  punishmentIdentifier: string;
  /** The Rule broken (its words come from `words`). */
  ruleIdentifier: string;
  /** Null: permanent. */
  endsAt: string | null;
  /** How many Punishment Reviews were asked for already. */
  reviewCount: number;
}

/** The Ban: when it ends (null: permanent), and the account's Punishments. */
export interface BanView {
  endsAt: string | null;
  punishments: BanPunishment[];
}

export interface BanScreenProperties {
  locale: AccountLocale;
  /** The Ban (`banState`, `activeIssuedPunishments`), on its way (not awaited: the screen shows at once). */
  ban: Promise<BanView>;
  /** The Applications' words for their Rules (`"<application identifier>.<rule identifier>"` or `"<rule identifier>"`). */
  words: IdentifierWords;
  /** The server action around `requestPunishmentReview`. */
  requestPunishmentReview: (request: { issuedPunishmentId: string; statement: string }) => Promise<ScreenAnswer>;
  /** The server action around `deleteAccount` (then signs out and leaves). */
  deleteAccount: () => Promise<ScreenAnswer>;
  /** The server action that signs the account out. */
  signOut: (form: FormData) => Promise<void>;
  /** The Authentication page, to add another Account. */
  addAccountHref: string;
  /** What else a banned Account can still do, below (Download Data, its Communication settings sections). */
  children?: ReactNode;
}
