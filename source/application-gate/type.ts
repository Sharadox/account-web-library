import type { Access } from "@sharadox/account-web-library/access-read/type";

/** Whether an Access's account gets into an Application: in, or kept out and why (`closed`: not let in yet). */
export type ApplicationGateEntry = { allowed: true } | { allowed: false; reason: string };

/** How an Application's site closes itself to anyone its account system doesn't let in (`answerApplicationGate`). */
export interface ApplicationGateOptions {
  /** Who sends the request: the session cookie of the domain's account site, or a Bearer token; null when nobody. */
  readAccess: (request: Request) => Promise<Access | null>;
  /** Whether the Access's account gets in (`closed` while it isn't let in, any other reason for a Ban and the like). */
  readEntry: (access: Access) => Promise<ApplicationGateEntry>;
  /** The account site's sign-in on the same branch, coming back to `back` (the path and query asked). */
  signInAddress: (locale: string, back: string) => string;
  /** The site's languages: a page's path starts with one; any other path signs in in the default one. */
  locales: { readonly isLocale: (value: string) => boolean; readonly defaultLocale: string };
  /**
   * Whether a path (with its language) is one of the application's own areas, whose pages draw a closed or banned
   * account themselves (the Not Open Yet page, a banned notice).
   */
  applicationPath: (path: string) => boolean;
  /** The application's home after the language (`/home`, `/vault`): what a closed or banned account's other pages draw. */
  applicationHome: string;
  /**
   * The paths anyone may read besides `APPLICATION_PUBLIC_PATHS` (a site's own icon files): exact, or a folder when
   * ending in `/`. None by default.
   */
  publicPaths?: readonly string[];
  /**
   * Routes that check a secret of their own and never a session (a cron's, a webhook's signature, test-only routes),
   * exact or a folder when ending in `/`: they go on whoever asks. None by default.
   */
  ownCheckPaths?: readonly string[];
}

/** What the gate decides for a request that goes on: as it is (`null`), or drawn as another path of the site. */
export interface ApplicationGatePass {
  rewrite: string | null;
}
