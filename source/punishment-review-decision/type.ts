/** What deciding a Punishment Review came to (`decided`: it was decided already). */
export type PunishmentReviewDecisionResult =
  | {
      decided: true;
      /** Tells the punished account (`punishment-review-decided`), in its bell and at its Contacts: run after the answer. */
      deliver: () => Promise<void>;
    }
  | { decided: false; reason: "owner" | "none" | "decided" };
