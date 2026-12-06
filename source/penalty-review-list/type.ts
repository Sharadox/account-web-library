import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** A Penalty Review asked for on one of the account's Applications (dates as ISO strings). */
export interface PenaltyReviewView {
  id: string;
  penaltyId: string;
  applicationKey: string;
  ruleKey: string;
  /** The Identifier the Penalty holds (without the `@`), or null. */
  identifier: string | null;
  statement: string;
  createdAt: string;
  /** Null while still to decide. */
  decision: { outcome: "upheld"; decidedAt: string } | null;
}

export interface PenaltyReviewListProperties {
  locale: AccountLocale;
  /** The Penalty Reviews to see (`listPenaltyReviews`), on their way: not awaited, the list shows at once. */
  penaltyReviews: Promise<PenaltyReviewView[]>;
  /** The Applications' words for their keys (Rules, and the Applications themselves). */
  words: KeyWords;
  /** The server action around `decidePenaltyReview` (lifted: the Penalty is deleted). */
  decidePenaltyReview: (input: { penaltyReviewId: string; outcome: "upheld" | "lifted" }) => Promise<ScreenAnswer>;
}
