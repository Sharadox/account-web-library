/** What deciding a Penalty Review came to (`decided`: it was decided already). */
export type PenaltyReviewDecisionResult = { decided: true } | { decided: false; reason: "owner" | "none" | "decided" };
