import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** A Punishment Review asked for on one of the account's Applications (dates as ISO strings). */
export interface PunishmentReviewView {
  id: string;
  issuedPunishmentId: string;
  /** The Punishment issued (`ban`). */
  punishmentIdentifier: string;
  applicationIdentifier: string;
  ruleIdentifier: string;
  /** The Identifier the Punishment holds (without the `@`), or null. */
  identifier: string | null;
  statement: string;
  createdAt: string;
  /** Null while still to decide. */
  decision: { outcome: "upheld"; decidedAt: string } | null;
}

export interface PunishmentReviewListProperties {
  locale: AccountLocale;
  /** The Punishment Reviews to see (`listPunishmentReviews`), on their way: not awaited, the list shows at once. */
  punishmentReviews: Promise<PunishmentReviewView[]>;
  /** The Applications' words for their identifiers (Rules, and the Applications themselves). */
  words: IdentifierWords;
  /** The server action around `decidePunishmentReview` (lifted: the Punishment is deleted). */
  decidePunishmentReview: (input: {
    punishmentReviewId: string;
    outcome: "upheld" | "lifted";
  }) => Promise<ScreenAnswer>;
}
