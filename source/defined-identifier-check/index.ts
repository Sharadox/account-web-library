/** Control characters (tabs and line breaks included). */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/**
 * Whether text can be an identifier an account defines for its own Application (the Application itself, its Actions,
 * Authorization Groups and Rules): any form, 1–100 characters, without spaces around it or control characters (the
 * database checks the same). Like every identifier, it is unique without regard to case within its scope; the
 * account system's own identifiers are kebab-case (`isSystemIdentifier`).
 *
 * @example
 * isDefinedIdentifier("Write Posts"); // true
 * isDefinedIdentifier(" padded "); // false
 */
export function isDefinedIdentifier(text: string): boolean {
  return text.length >= 1 && text.length <= 100 && text === text.trim() && !CONTROL.test(text);
}
