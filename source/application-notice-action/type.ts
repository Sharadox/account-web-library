/** The buttons of an application's notice: one link to the account site, and Sign Out when the site gives it. */
export interface ApplicationNoticeActionProperties {
  /** Where the link leads, on the account site of the same branch. */
  href: string;
  /** The link's words. */
  label: string;
  /** The server action that signs out the account in use (none: no Sign Out button). */
  signOut?: (form: FormData) => Promise<void>;
  /** Sign Out's words. */
  signOutLabel: string;
}
