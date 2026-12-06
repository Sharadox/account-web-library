/** One of an account's Authentication Methods. */
export type AuthenticationMethod =
  | { id: string; kind: "email"; contactId: string; address: string; required: boolean; createdAt: Date }
  | { id: string; kind: "authenticator-application"; required: boolean; createdAt: Date };
