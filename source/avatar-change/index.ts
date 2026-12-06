import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { AvatarChange, AvatarChangeResult, AvatarRemoval } from "@sharadox/account-web-library/avatar-change/type";
import { readAvatar } from "@sharadox/account-web-library/avatar-read";
import { fileKey } from "@sharadox/account-web-library/file-key";
import { removeFiles } from "@sharadox/account-web-library/file-removal";
import { checkUpload } from "@sharadox/account-web-library/upload-check";

/** Where Avatars are kept in an Application. */
const AREA = "account";

/** The thing in the area: Avatars. */
const THING = "avatar";

/**
 * Sets an account's Avatar, stored exactly as uploaded once `checkUpload` accepts it (any of PNG, JPEG, GIF, WebP,
 * AVIF, SVG; pass the file's name so its extension is checked too). In order, so no object is ever left without its
 * row: the new file's row, its object (the row is deleted again if storing fails), then the old Avatar through
 * `removeFiles` (its object, confirmed gone, then its rows), and only then the new Avatar row. If the old object
 * can't be deleted, the new file is removed again and the old Avatar stays.
 *
 * @example
 * const file = form.get("avatar") as File;
 * const result = await setAvatar(server, {
 *   accountId,
 *   bytes: new Uint8Array(await file.arrayBuffer()),
 *   contentType: file.type,
 *   fileName: file.name,
 * });
 */
export async function setAvatar(
  server: AccountServer,
  { accountId, bytes, contentType, now = Date.now(), ...limits }: AvatarChange,
): Promise<AvatarChangeResult> {
  const check = await checkUpload(bytes, { declaredType: contentType, ...limits });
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
  if (previous && !(await removeFiles(server, { fileIds: [previous.fileId] })).removed) {
    await removeFiles(server, { fileIds: [file.id] });
    return { changed: false, reason: "file-storage" };
  }
  await server.database.insertInto("account_avatar").values({ account_id: accountId, file_id: file.id }).execute();
  return { changed: true, fileId: file.id, key };
}

/**
 * Removes an account's Avatar through `removeFiles`: its object first, confirmed gone, then its rows (an object still
 * there, or a storage that fails, keeps them, to try again).
 *
 * @example
 * await removeAvatar(server, { accountId }); // { removed: true }
 */
export async function removeAvatar(
  server: AccountServer,
  { accountId }: { accountId: string },
): Promise<AvatarRemoval> {
  const avatar = await readAvatar(server, { accountId });
  if (!avatar) return { removed: false };
  const removal = await removeFiles(server, { fileIds: [avatar.fileId] });
  return removal.removed ? { removed: true } : { removed: false, reason: removal.reason };
}
