/**
 * What an Access is, fixed when it is made. It only identifies the Access: what it may do is decided by the account's
 * Roles and the Access's specific Authorizations, whatever its kind.
 *
 * - `human`: a person signed in (every Sign In, on the site or with an Application, makes one);
 * - `artificial-intelligence`: a key given to an artificial intelligence agent to use the systems;
 * - `application`: a key a program's code uses, acting as the account.
 */
export type AccessKind = "human" | "artificial-intelligence" | "application";

/** The kinds Create Access may make (never `human`: only signing in makes those). */
export type CreatableAccessKind = Exclude<AccessKind, "human">;
