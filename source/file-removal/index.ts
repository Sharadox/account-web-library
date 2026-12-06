import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { fileKey } from "@sharadox/account-web-library/file-key";
import type { FileRemoval } from "@sharadox/account-web-library/file-removal/type";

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
export async function removeFiles(server: AccountServer, { fileIds }: { fileIds: string[] }): Promise<FileRemoval> {
  if (fileIds.length === 0) return { removed: true, count: 0 };
  const files = await server.database
    .selectFrom("file")
    .select(["id", "branch", "area", "thing", "extension"])
    .where("id", "in", fileIds)
    .orderBy("id")
    .execute();
  for (const file of files) {
    const key = fileKey({
      branch: file.branch,
      area: file.area,
      thing: file.thing,
      fileId: file.id,
      extension: file.extension,
    });
    await server.fileStorage.remove(key);
    if (await server.fileStorage.get(key)) return { removed: false, reason: "file-storage" };
  }
  if (files.length > 0) {
    const ids = files.map(({ id }) => id);
    await server.database.transaction().execute(async (transaction) => {
      await transaction.deleteFrom("account_avatar").where("file_id", "in", ids).execute();
      await transaction.deleteFrom("file").where("id", "in", ids).execute();
    });
  }
  return { removed: true, count: files.length };
}
