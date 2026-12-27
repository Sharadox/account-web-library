/**
 * How the person said which account: by Identifier, by Email, by a passkey (discoverable: no Identifier; once proven,
 * `authenticationMethodId` is that passkey's), or already signed in (an Action).
 */
export type AuthenticationIdentification =
  | { type: "identifier"; value: string }
  | { type: "email"; address: string }
  | { type: "passkey"; authenticationMethodId?: string }
  | { type: "access" };

/**
 * An Authentication in progress, carried sealed between steps (see `sealAuthentication`): nothing is stored until it
 * completes, and nobody can read from it whether an account exists.
 */
export interface AuthenticationState {
  /** Signing in (or creating an account), or an Action for an Access already signed in. */
  purpose: "sign-in" | "action";
  /** Random per Authentication: method references don't repeat between Authentications. */
  nonce: string;
  identification: AuthenticationIdentification;
  /** The account, once known (an Identifier's at the start, an Email's or a passkey's once proven); null until then. */
  accountId: string | null;
  /** The Access an Action's Authentication is for. */
  accessId?: string;
  /** The ids of the Authentication Methods proven. */
  proven: string[];
  /** The Contact of the identifying Email, once its code was proven. */
  emailContactId?: string;
  /** When a code was last sent, by method reference (milliseconds since 1970). */
  sent: Record<string, number>;
}
