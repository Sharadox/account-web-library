/** Lowercase words of letters and digits, each starting with a letter for the first, joined by single `-`. */
const PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * Whether text is a key, as Applications, Actions, Authorization Groups, Rules, Notifications and Communications are
 * stored (their words come from internationalization): lowercase words joined by `-`, at most 100 characters (the
 * database checks the same).
 *
 * @example
 * isKey("luis-pires-decor"); // true
 * isKey("Luis Pires"); // false
 */
export function isKey(text: string): boolean {
  return text.length <= 100 && PATTERN.test(text);
}
