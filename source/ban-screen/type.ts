import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** A Penalty in force, as the Ban screen shows it (`ActivePenalty` with ISO dates). */
export interface BanPenalty {
  penaltyId: string;
  applicationKey: string;
  /** The Rule broken (its words come from `words`). */
  ruleKey: string;
  /** Null: permanent. */
  endsAt: string | null;
  /** How many Penalty Reviews were asked for already. */
  reviewCount: number;
}

/** The Ban: when it ends (null: permanent), and the account's Penalties. */
export interface BanView {
  endsAt: string | null;
  penalties: BanPenalty[];
}

export interface BanScreenProperties {
  locale: AccountLocale;
  /** The Ban (`banState`, `activePenalties`), on its way (not awaited: the screen shows at once). */
  ban: Promise<BanView>;
  /** The Applications' words for their Rules (`"<application key>.<rule key>"` or `"<rule key>"`). */
  words: KeyWords;
  /** The server action around `requestPenaltyReview`. */
  requestPenaltyReview: (request: { penaltyId: string; statement: string }) => Promise<ScreenAnswer>;
  /** The server action around `deleteAccount` (then signs out and leaves). */
  deleteAccount: () => Promise<ScreenAnswer>;
  /** The server action that signs the account out. */
  signOut: (form: FormData) => Promise<void>;
  /** The Authentication page, to add another Account. */
  addAccountHref: string;
}
