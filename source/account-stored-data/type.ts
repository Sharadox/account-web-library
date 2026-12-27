import type { Words } from "@sharadox/account-web-library/account-words/type";

/**
 * How a stored piece of data is protected: `end-to-end` (only the person's own devices can open it), `server`
 * (encrypted on our servers, opened only to do its work), `not-yet` (to be encrypted on our servers, not yet), `none`
 * (readable, for its `reason`).
 */
export type StoredDataProtection = "end-to-end" | "server" | "not-yet" | "none";

/** One piece of data an application stores, as the Encryption area lists it. */
export interface StoredData {
  key: string;
  label: Words;
  protection: StoredDataProtection;
  /** Why it isn't encrypted (required in spirit for `none`). */
  reason?: Words;
}
