/** Who changes an Application's return addresses, and which. */
export interface ApplicationAddressChange {
  actorAccountId: string;
  applicationId: string;
  address: string;
}

/** What adding a return address came to. */
export type ApplicationAddressAddition = { added: true } | { added: false; reason: "owner" | "address-invalid" };

/** What removing a return address came to. */
export type ApplicationAddressRemoval = { removed: true } | { removed: false; reason: "owner" };
