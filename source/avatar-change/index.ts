import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AvatarChange, AvatarChangeResult } from "@sharadox/account-web-library/avatar-change/type";
import { readAvatar } from "@sharadox/account-web-library/avatar-read";
import { fileKey } from "@sharadox/account-web-library/file-key";
import { checkImage } from "@sharadox/account-web-library/image-check";

/** Where Avatars are kept in an Application. */
const AREA = "account";

/** The thing in the area: Avatars. */
const THING = "avatar";

/**
 * Sets an account's Avatar, stored exactly as uploaded once `checkImage` accepts it (any of PNG, JPEG, GIF, WebP,
 * AVIF, SVG). In order, so no object is ever left without its row: the new file's row, its object (the row is
 * deleted again if storing fails), then the old object, and only then the old rows.
 *
 * @example
 * const result = await setAvatar(server, { accountId, bytes: new Uint8Array(await file.arrayBuffer()), contentType: file.type });
 */
export async function setAvatar(
  server: AccountServer,
  { accountId, bytes, contentType, maximumBytes, now = Date.now() }: AvatarChange,
): Promise<AvatarChangeResult> {
  const check = checkImage(bytes, contentType, maximumBytes === undefined ? {} : { maximumBytes });
  if (!check.accepted) return { changed: false, reason: check.reason };
  const application = await server.database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", server.application.identifier))
    .executeTakeFirst();
  if (!application) return { changed: false, reason: "application" };
  const account = await server.database
    .selectFrom("account")
    .select("id")
    .where("id", "=", accountId)
    .executeTakeFirst();
  if (!account) return { changed: false, reason: "account" };
  const file = await server.database
    .insertInto("file")
    .values({
      application_id: application.id,
      branch: server.application.branch,
      area: AREA,
      thing: THING,
      extension: check.extension,
      content_type: check.contentType,
      byte_size: bytes.length,
      created_at: new Date(now),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const key = fileKey({
    branch: server.application.branch,
    area: AREA,
    thing: THING,
    fileId: file.id,
    extension: check.extension,
  });
  try {
    await server.fileStorage.put(key, bytes, check.contentType);
  } catch (error) {
    await server.database.deleteFrom("file").where("id", "=", file.id).execute();
    throw error;
  }
  const previous = await readAvatar(server, { accountId });
  if (previous) await server.fileStorage.remove(previous.key);
  await server.database.transaction().execute(async (transaction) => {
    if (previous) {
      await transaction.deleteFrom("account_avatar").where("account_id", "=", accountId).execute();
      await transaction.deleteFrom("file").where("id", "=", previous.fileId).execute();
    }
    await transaction.insertInto("account_avatar").values({ account_id: accountId, file_id: file.id }).execute();
  });
  return { changed: true, fileId: file.id, key };
}

/**
 * Removes an account's Avatar: its object first, then its rows (a failed deletion keeps them, to try again).
 *
 * @example
 * await removeAvatar(server, { accountId }); // { removed: true }
 */
export async function removeAvatar(
  server: AccountServer,
  { accountId }: { accountId: string },
): Promise<{ removed: boolean }> {
  const avatar = await readAvatar(server, { accountId });
  if (!avatar) return { removed: false };
  await server.fileStorage.remove(avatar.key);
  await server.database.transaction().execute(async (transaction) => {
    await transaction.deleteFrom("account_avatar").where("account_id", "=", accountId).execute();
    await transaction.deleteFrom("file").where("id", "=", avatar.fileId).execute();
  });
  return { removed: true };
}
