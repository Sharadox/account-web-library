/** A key of an Application's Action. */
export interface ExportedAction {
  applicationKey: string;
  actionKey: string;
}

/** A Penalty Review and its decision (null: not decided yet). */
export interface ExportedPenaltyReview {
  statement: string;
  createdAt: string;
  decision: { outcome: "upheld"; decidedAt: string } | null;
}

/**
 * Everything the account model keeps about an account, for downloading one's own data (GDPR articles 15 and 20):
 * plain JSON, every time in ISO 8601, never a secret, a token or a hash.
 */
export interface AccountExport {
  exportedAt: string;
  account: { name: string; createdAt: string };
  identifier: string;
  emails: { address: string; required: boolean; createdAt: string }[];
  authenticationMethods: { kind: "email" | "authenticator-application"; required: boolean; createdAt: string }[];
  accesses: {
    createdAt: string;
    expiresAt: string | null;
    authenticatedAt: string | null;
    applicationKey: string | null;
    actions: ExportedAction[];
  }[];
  authorizationGroups: { applicationKey: string; groupKey: string }[];
  applications: { key: string; createdAt: string }[];
  notifications: { key: string; createdAt: string; readAt: string | null }[];
  disabledCommunications: string[];
  avatar: { contentType: string; byteSize: number; createdAt: string } | null;
  penalties: {
    applicationKey: string;
    ruleKey: string;
    ban: boolean;
    createdAt: string;
    endsAt: string | null;
    reviews: ExportedPenaltyReview[];
  }[];
}
