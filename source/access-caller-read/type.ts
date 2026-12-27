import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";

/** Where `readCallerAccess` looks for the caller. */
export interface CallerAccessOptions {
  /** The account system's database (its search path on the account schema). */
  database: Kysely<AccountDatabase>;
  /** The product's own Application (`calendar`): the Application of the Bearer tokens it accepts. */
  applicationIdentifier: string;
  /** The account site's Application (`sharadox`): the Application of the session cookie's sign-ins. */
  parentApplicationIdentifier: string;
  /**
   * The account site's session cookies on this environment: `access` (the signed-in tokens, joined by `.`) and
   * `current` (the Access id in use). Left out, only Bearer tokens are read.
   */
  cookieNames?: { access: string; current: string } | undefined;
  now?: number;
}

/** The caller's Access (null: none valid), and whether it came from, or was looked for in, the cookie. */
export interface CallerAccess {
  access: Access | null;
  /** True when the request carried the session cookie: a change then needs an allowed `Origin`. */
  cookie: boolean;
}
