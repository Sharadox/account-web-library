/** What making an Application's secret came to: the secret, shown this once. */
export type ApplicationSecretCreate = { created: true; secret: string } | { created: false; reason: "owner" };

/** What removing an Application's secret came to. */
export type ApplicationSecretDelete = { removed: true } | { removed: false; reason: "owner" };

/** Whether an Application has a secret, and whether the one given is it. */
export type ApplicationSecretCheck = "absent" | "valid" | "invalid";
