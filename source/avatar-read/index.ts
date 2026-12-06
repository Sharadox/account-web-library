import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { Avatar } from "@sharadox/account-web-library/avatar-read/type";
import { fileKey } from "@sharadox/account-web-library/file-key";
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
    .innerJoin("file", "file.id", "account_avatar.file_id")
    .select([
      "file.id",
      "file.branch",
      "file.area",
      "file.thing",
      "file.extension",
      "file.content_type",
      "file.byte_size",
      "file.created_at",
    ])
    .where("account_avatar.account_id", "=", accountId)
    .executeTakeFirst();
  return (
    row && {
      fileId: row.id,
      key: fileKey({
        branch: row.branch,
        area: row.area,
        thing: row.thing,
        fileId: row.id,
        extension: row.extension,
      }),
      contentType: row.content_type,
      byteSize: row.byte_size,
      createdAt: row.created_at,
    }
  );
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
