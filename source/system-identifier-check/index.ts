/** Lowercase words of letters and digits, each starting with a letter for the first, joined by single `-`. */
const PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * Whether text is a system identifier, as the account system stores its own things (its Application, Actions,
 * Authorization Groups, Punishment types, Notifications and Communications; their words come from
 * internationalization): kebab-case, lowercase words joined by `-`, at most 100 characters (the database checks the
 * same).
 *
 * @example
 * isSystemIdentifier("luis-pires-decor"); // true
 * isSystemIdentifier("Luis Pires"); // false
 */
export function isSystemIdentifier(text: string): boolean {
  return text.length <= 100 && PATTERN.test(text);
}
