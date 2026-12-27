/**
 * The Application an Access may be made for (`findGrantableApplication`): found, or refused: `application` (not the
 * site's own nor one of its sub-Applications), `closed` (not open yet, and the account isn't let in).
 */
export type GrantableApplication =
  { found: true; applicationId: string } | { found: false; reason: "application" | "closed" };
