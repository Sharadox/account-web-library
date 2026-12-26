import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { Avatar } from "@sharadox/account-web-library/avatar-read/type";
import { readFiles } from "@sharadox/account-web-library/file-record";
import type { StoredObject } from "@sharadox/account-web-library/file-storage/type";

/**
 * An account's Avatar (its file and object key), or undefined without one.
 *
 * @example
 * const avatar = await readAvatar(server, { accountId }); // show `/avatar/${avatar.fileId}.${extension}`
 */
export async function readAvatar(
  server: AccountServer,
  { accountId }: { accountId: string },
): Promise<Avatar | undefined> {
  const row = await server.database
    .selectFrom("account_avatar")
    .select("file_id")
    .where("account_id", "=", accountId)
    .executeTakeFirst();
  if (!row) return undefined;
  const [file] = await readFiles(server.database, { fileIds: [row.file_id] });
  const { fileId, key, contentType, byteSize, createdAt } = file!;
  return { fileId, key, contentType, byteSize, createdAt };
}

/**
 * The bytes and type of an Avatar, by its file id, for serving it in its own format (SVG included); undefined for a
 * file that isn't an Avatar or whose object is missing.
 *
 * @example
 * const object = await readAvatarObject(server, { fileId });
 * return object ? new Response(object.bytes, { headers: { "Content-Type": object.contentType } }) : notFound();
 */
export async function readAvatarObject(
  server: AccountServer,
  { fileId }: { fileId: string },
): Promise<StoredObject | undefined> {
  const owner = await server.database
    .selectFrom("account_avatar")
    .select("account_id")
    .where("file_id", "=", fileId)
    .executeTakeFirst();
  if (!owner) return undefined;
  const avatar = await readAvatar(server, { accountId: owner.account_id });
  return server.fileStorage.get(avatar!.key);
}
