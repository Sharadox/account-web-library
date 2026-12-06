/** What deciding a Punishment Review came to (`decided`: it was decided already). */
export type PunishmentReviewDecisionResult =
  { decided: true } | { decided: false; reason: "owner" | "none" | "decided" };
