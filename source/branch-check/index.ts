/** Lowercase words of letters and digits joined by single `.` or `-` (`index`, `development`, `x.development`). */
const PATTERN = /^[a-z0-9]+([.-][a-z0-9]+)*$/;

/**
 * Whether text is a git branch name as the workspace names them (`index`, `development`, `<feature>.development`):
 * lowercase letters and digits joined by single `.` or `-`, at most 100 characters (the database checks the same).
 * Files are stored under their branch, so a branch name is also an object key's first segment.
 *
 * @example
 * isBranchName("punishment.development"); // true
 * isBranchName("../index"); // false
 */
export function isBranchName(text: string): boolean {
  return text.length <= 100 && PATTERN.test(text);
}
