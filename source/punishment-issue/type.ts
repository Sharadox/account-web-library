import type { PunishmentType } from "@sharadox/account-web-library/punishment-type/type";

/** What issuing the Punishments of a Rule takes. */
export interface PunishmentIssue {
  /** The owner of the Rule's Application. */
  actorAccountId: string;
  ruleId: string;
  /** The account that broke the Rule. */
  accountId: string;
  now?: number;
}

/** A Punishment given: its type and its end (null: permanent). */
export interface IssuedPunishment {
  punishmentId: string;
  type: PunishmentType;
  endsAt: Date | null;
}

/**
 * What issuing came to: every Punishment the Rule carries, given (`none`: no such Rule or account; `punishment`: the
 * Rule carries no Punishment).
 */
export type PunishmentIssueResult =
  | {
      issued: true;
      punishments: IssuedPunishment[];
      /** Tells the account (`punishment-issued`), in its bell and at its Contacts: run after the answer. */
      deliver: () => Promise<void>;
    }
  | { issued: false; reason: "owner" | "none" | "punishment" };
