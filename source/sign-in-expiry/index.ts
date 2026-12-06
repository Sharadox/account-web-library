/** How long a Sign In's Access lasts when the person asks for it to be deleted ("Delete this Access after 30 days"). */
export const SIGN_IN_TEMPORARY_DAYS = 30;

/**
 * When a Sign In's Access expires: never (null) unless the person checked "Delete this Access after 30 days" on the
 * Authentication screen, then 30 days after its creation.
 *
 * @example
 * signInExpiry({ deleteAfterThirtyDays: true, now: Date.now() }); // a Date 30 days ahead
 */
export function signInExpiry({
  deleteAfterThirtyDays,
  now,
}: {
  deleteAfterThirtyDays: boolean;
  now: number;
}): Date | null {
  return deleteAfterThirtyDays ? new Date(now + SIGN_IN_TEMPORARY_DAYS * 86_400_000) : null;
}
