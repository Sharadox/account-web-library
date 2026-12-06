import { isBranchName } from "@sharadox/account-web-library/branch-check";
import type { FileKeyParts } from "@sharadox/account-web-library/file-key/type";

/**
 * The key of a file's object in the Application's bucket (named after the Application), derived from its row:
 * `<branch>/<area>/<thing>/<file id>.<extension>`.
 *
 * @example
 * fileKey({ branch: "index", area: "account", thing: "avatar", fileId, extension: "png" });
 * // "index/account/avatar/0193….png"
 */
export function fileKey({ branch, area, thing, fileId, extension }: FileKeyParts): string {
  return `${branch}/${area}/${thing}/${fileId}.${extension}`;
}

/**
 * The prefix of every object stored under a branch (`<branch>/`); throws for anything that isn't a branch name, so
 * a listing or deletion never reaches beyond one branch.
 *
 * @example
 * fileKeyPrefix("x.development"); // "x.development/"
 */
export function fileKeyPrefix(branch: string): string {
  if (!isBranchName(branch)) throw new Error(`"${branch}" is not a branch name`);
  return `${branch}/`;
}
