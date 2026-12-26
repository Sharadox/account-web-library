/**
 * The wrap stored, or why not: `invalid` (a value without its shape), `key` (encryption isn't set up), `passkey` (not
 * one of the account's passkeys).
 */
export type AccountKeyPasskeyWrapAdd = { added: true } | { added: false; reason: "invalid" | "key" | "passkey" };
