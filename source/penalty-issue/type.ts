/** What issuing a Penalty takes. */
export interface PenaltyIssue {
  /** The owner of the Rule's Application. */
  actorAccountId: string;
  ruleId: string;
  /** The account that broke the Rule. */
  accountId: string;
  /** For a Penalty that isn't a Ban: when it ends (null or absent: never). A Ban's end comes from its Rule. */
  endsAt?: Date | null;
  now?: number;
}

/** What issuing a Penalty came to (`none`: no such Rule or account; `ends-invalid`: an end not after now). */
export type PenaltyIssueResult =
  | { issued: true; penaltyId: string; endsAt: Date | null }
  | { issued: false; reason: "owner" | "none" | "ends-invalid" };
