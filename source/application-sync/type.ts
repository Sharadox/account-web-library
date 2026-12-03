/** How an application signs people in here (an OAuth client). Every address must match exactly, over https. */
export interface ClientDeclaration {
  /** Where people come back to after signing in. */
  redirectAddresses: string[];
  /** Where people may be sent after signing out. */
  afterLogoutAddresses?: string[];
  /** Told when a person signs out, server to server. */
  backChannelLogoutAddress?: string;
  /** The public key it signs its requests with (a P-256 JSON Web Key); without one it is a public client. */
  publicKey?: JsonWebKey;
}

/** What an application declares in its code, synced at each deploy. */
export interface ApplicationDeclaration {
  /** Its permanent short name, the prefix of its permissions (`platform`). */
  key: string;
  name: string;
  /** Each starts with `<key>.`. */
  permissions: { key: string; description: string }[];
  roles: {
    key: string;
    name: string;
    /** Keys from `permissions`. */
    permissions: string[];
    /** The role every account holds without a grant (one at most). */
    default?: boolean;
    /** While granted, only this role's permissions count (a ban). */
    exclusive?: boolean;
  }[];
  /** Its way of signing people in; without it, it has none. */
  client?: ClientDeclaration;
}

export type ApplicationSyncResult =
  | { synced: true }
  | { synced: false; reason: "foreign-permission" | "unknown-permission" | "defaults"; detail: string };
