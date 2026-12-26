import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { isBranchName } from "@sharadox/account-web-library/branch-check";
import type { BranchFileDelete } from "@sharadox/account-web-library/branch-file-delete/type";
import { fileAreaPrefix } from "@sharadox/account-web-library/file-key";
import { ACCOUNT_FILE_AREA } from "@sharadox/account-web-library/file-type";
import { deleteBranchRow, readFiles } from "@sharadox/account-web-library/file-record";
import { removeFiles } from "@sharadox/account-web-library/file-delete";

/** The branches whose files are never deleted this way. */
const PROTECTED_BRANCHES = new Set(["index", "development"]);

/**
 * Deletes everything a deleted git branch stored, for the site to call when a branch goes: first every `file` row of
 * the branch through `removeFiles` (objects first, confirmed gone, then the rows pointing to them), then any object
 * still under the branch's account area (`<branch>/account/`; another application's objects are left to it), confirmed by listing again. Refuses anything that isn't a branch
 * name, `index`, `development` and the server's own branch.
 *
 * @example
 * const result = await deleteBranchFiles(server, { branch: "punishment.development" });
 */
export async function deleteBranchFiles(
  server: AccountServer,
  { branch }: { branch: string },
): Promise<BranchFileDelete> {
  if (!isBranchName(branch)) return { deleted: false, reason: "branch-invalid" };
  if (PROTECTED_BRANCHES.has(branch) || branch === server.application.branch)
    return { deleted: false, reason: "branch-protected" };
  const files = await readFiles(server.database, { branch });
  const removal = await removeFiles(server, { fileIds: files.map(({ fileId }) => fileId) });
  if (!removal.removed) return { deleted: false, reason: removal.reason };
  const prefix = fileAreaPrefix(branch, ACCOUNT_FILE_AREA);
  const left = await server.fileStorage.list(prefix);
  for (const { key } of left) await server.fileStorage.remove(key);
  if ((await server.fileStorage.list(prefix)).length > 0) return { deleted: false, reason: "file-storage" };
  await deleteBranchRow(server.database, branch);
  return { deleted: true, files: removal.count, objects: left.length };
}
