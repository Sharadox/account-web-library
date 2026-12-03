export interface AccessQuestion {
  /** The access token, as received. */
  token: string;
  /** The application asking: only its permissions are told. */
  application: string;
  /** The resource the action is on (`platform:project:42`), for roles limited to one. */
  resource?: string;
  /** Milliseconds since 1970 (now by default). */
  now?: number;
}

export type Access =
  | { active: false }
  | {
      active: true;
      accountId: string;
      /** The person an agent belongs to; null for people. */
      ownerId: string | null;
      /** Who acts for the account; null for an agent acting alone. */
      client: { id: string; key: string; trusted: boolean } | null;
      grantId: string | null;
      scope: string[];
      /** What it may do in the application, worked out now. */
      permissions: string[];
      expiresAt: Date;
    };
