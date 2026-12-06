/** What asking for a Punishment Review came to (`none`: not one of the account's active Punishments; `limit`: two already). */
export type PunishmentReviewRequest =
  { requested: true; punishmentReviewId: string } | { requested: false; reason: "none" | "statement" | "limit" };

/** A Punishment Review, as the Application's owner sees it. */
export interface PunishmentReviewSummary {
  id: string;
  punishmentId: string;
  applicationIdentifier: string;
  ruleIdentifier: string;
  /** The Identifier the Punishment is attached to, or null. */
  identifier: string | null;
  statement: string;
  createdAt: Date;
  /** Null while still to decide (a lifted Punishment is deleted, reviews and all). */
  decision: { outcome: "upheld"; decidedAt: Date } | null;
}
