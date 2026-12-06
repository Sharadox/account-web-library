/** A Penalty in force on an account. */
export interface ActivePenalty {
  penaltyId: string;
  applicationKey: string;
  /** The Rule broken, as a key (the words come from internationalization). */
  ruleKey: string;
  /** Whether it is a Ban. */
  ban: boolean;
  createdAt: Date;
  /** Null: permanent. */
  endsAt: Date | null;
  /** How many Penalty Reviews were asked for (at most two). */
  reviewCount: number;
}
