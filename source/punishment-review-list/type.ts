import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";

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
  punishmentReviews: Promise<Page<PunishmentReviewView>>;
  /** Reads the next page (a server action around `listPunishmentReviews`), as the list's end scrolls near. */
  readPunishmentReviewPage: PageRead<PunishmentReviewView>;
  /** The Applications' words for their identifiers (Rules, and the Applications themselves). */
  words: IdentifierWords;
  /** The server action around `decidePunishmentReview` (lifted: the Punishment is deleted). */
  decidePunishmentReview: (input: {
    punishmentReviewId: string;
    outcome: "upheld" | "lifted";
  }) => Promise<ScreenAnswer>;
}
