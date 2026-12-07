/**
 * What an Access is. It only identifies the Access: what it may do is decided by the account's Roles and the Access's
 * specific Authorizations, whatever its type. Each type is a table of its own, and every Access has exactly one row
 * in them; whoever may write the Access may switch it (`access-type:write`).
 *
 * - `human`: a person (every Sign In, on the site or with an Application, makes one);
 * - `artificial-intelligence`: an artificial intelligence agent using the systems;
 * - `application`: a program's code, acting as the account.
 */
export type AccessType = "human" | "artificial-intelligence" | "application";

/** The table of an Access type's rows. */
export type AccessTypeTable = "access_human" | "access_artificial_intelligence" | "access_application";
