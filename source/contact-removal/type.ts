/** What removing a Contact came to: `none` when it isn't the account's, `last` when it is its last Contact. */
export type ContactRemoval = { removed: true } | { removed: false; reason: "none" | "last" };
