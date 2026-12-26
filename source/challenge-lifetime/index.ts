/**
 * How long a proof-of-work challenge from `issueChallenge` can be solved and sent back, in seconds. Safe for browser
 * code: no server module behind it.
 *
 * @example
 * createChallenge({ secret, difficulty, lifetimeSeconds: CHALLENGE_LIFETIME_SECONDS });
 */
export const CHALLENGE_LIFETIME_SECONDS = 300;

/**
 * How long the page keeps a prepared (solved, unused) solution before replacing it with a fresh one, in seconds:
 * a minute before its challenge could run out, counted from when the page got it, so the browser's clock never
 * matters.
 *
 * @example
 * setTimeout(renew, CHALLENGE_RENEWAL_SECONDS * 1000);
 */
export const CHALLENGE_RENEWAL_SECONDS = 240;
