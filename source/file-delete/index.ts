import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { readFiles } from "@sharadox/account-web-library/file-record";
import type { FileDelete } from "@sharadox/account-web-library/file-delete/type";

/**
 * Removes files the only safe way: first each one's object, confirmed gone (read back after deleting it; one still
 * there stops everything and refuses), and only then, at once, the rows that point to them (Avatars) and the file rows
 * themselves (which the database keeps until then). Every deletion of files goes through here: Avatars, Applications,
 * accounts and branches. A storage that fails throws, and the rows stay too.
 *
 * @example
 * const removal = await removeFiles(server, { fileIds: [avatar.fileId] });
 * if (!removal.removed) return { reason: removal.reason };
 */
export async function removeFiles(server: AccountServer, { fileIds }: { fileIds: string[] }): Promise<FileDelete> {
  if (fileIds.length === 0) return { removed: true, count: 0 };
  const files = await readFiles(server.database, { fileIds });
  for (const { key } of files) {
    await server.fileStorage.remove(key);
    if (await server.fileStorage.get(key)) return { removed: false, reason: "file-storage" };
  }
  if (files.length > 0) {
    const ids = files.map(({ fileId }) => fileId);
    await inTransaction(server.database, async (transaction) => {
      await transaction.deleteFrom("account_avatar").where("file_id", "in", ids).execute();
      await transaction.deleteFrom("file").where("id", "in", ids).execute();
    });
  }
  return { removed: true, count: files.length };
}
