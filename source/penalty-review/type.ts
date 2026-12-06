/** What asking for a Penalty Review came to (`none`: not one of the account's active Penalties; `limit`: two already). */
export type PenaltyReviewRequest =
  { requested: true; penaltyReviewId: string } | { requested: false; reason: "none" | "statement" | "limit" };

/** A Penalty Review, as the Application's owner sees it. */
export interface PenaltyReviewSummary {
  id: string;
  penaltyId: string;
  applicationKey: string;
  ruleKey: string;
  /** The Identifier the Penalty is attached to, or null. */
  identifier: string | null;
  statement: string;
  createdAt: Date;
  /** Null while still to decide (a lifted Penalty is deleted, reviews and all). */
  decision: { outcome: "upheld"; decidedAt: Date } | null;
}
