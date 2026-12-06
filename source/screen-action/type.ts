/** Why the account system refused something (the reasons `explainRefusal` words). */
export interface ScreenRefusal {
  reason: string;
  retryAfterSeconds?: number;
}

/** What a screen's server action answers: null once done, or why not. */
export type ScreenAnswer = ScreenRefusal | null;
