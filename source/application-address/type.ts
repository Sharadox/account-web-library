/** Who changes an Application's return addresses, and which. */
export interface ApplicationAddressInput {
  actorAccountId: string;
  applicationId: string;
  address: string;
}

/** What adding a return address came to. */
export type ApplicationAddressAdd = { added: true } | { added: false; reason: "owner" | "address-invalid" };

/** What removing a return address came to. */
export type ApplicationAddressDelete = { removed: true } | { removed: false; reason: "owner" };
