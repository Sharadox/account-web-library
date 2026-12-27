import type { PasskeyTransport } from "@sharadox/account-web-library/passkey-transport";

/** One of an account's passkeys, as its screen and the API show it. */
export interface Passkey {
  authenticationMethodId: string;
  passkeyId: string;
  createdAt: Date;
  /** Whether its authenticator gives PRF: only then can it open the account's encrypted data. */
  prf: boolean;
  /** Whether it is a Required Authentication Method. */
  required: boolean;
  transports: PasskeyTransport[];
}
