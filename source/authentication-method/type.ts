/** One of an account's Authentication Methods. */
export type AuthenticationMethod =
  | { id: string; type: "email"; contactId: string; address: string; required: boolean; createdAt: Date }
  | { id: string; type: "authenticator-application"; required: boolean; createdAt: Date };
