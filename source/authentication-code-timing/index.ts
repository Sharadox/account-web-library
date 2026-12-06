/**
 * How long an Authentication Code works, in seconds (also the page's countdown). Safe for browser code: no server
 * module behind it.
 *
 * @example
 * <CodeDialog lifetimeSeconds={AUTHENTICATION_CODE_LIFETIME_SECONDS} … />
 */
export const AUTHENTICATION_CODE_LIFETIME_SECONDS = 600;

/**
 * How long before another code may be sent to the same Contact, in seconds.
 *
 * @example
 * const resendAt = new Date(sentAt + AUTHENTICATION_CODE_RESEND_SECONDS * 1000);
 */
export const AUTHENTICATION_CODE_RESEND_SECONDS = 60;

/**
 * How many tries an Authentication Code allows.
 *
 * @example
 * if (attempts >= AUTHENTICATION_CODE_ATTEMPTS) deleteCode();
 */
export const AUTHENTICATION_CODE_ATTEMPTS = 5;
