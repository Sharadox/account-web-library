/** One of an account's Authentication Methods. */
export type AuthenticationMethod =
  | { id: string; type: "email"; contactId: string; address: string; required: boolean; createdAt: Date }
  | { id: string; type: "authenticator-application"; required: boolean; createdAt: Date }
  /** A passkey (a Device): `prf` says whether its authenticator gives PRF, so it can open encrypted data. */
  | { id: string; type: "passkey"; passkeyId: string; prf: boolean; required: boolean; createdAt: Date };
