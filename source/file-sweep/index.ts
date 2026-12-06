import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { fileKey, fileKeyPrefix } from "@sharadox/account-web-library/file-key";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/** How old an object without a row must be before it goes: an upload still being saved has a moment to get its row. */
const ORPHAN_AGE_MILLISECONDS = 86_400_000;

/** The file id an object key ends with (`…/<id>.<extension>`), if it ends with one. */
function fileIdOf(key: string): string | undefined {
  const name = key.slice(key.lastIndexOf("/") + 1);
  const id = name.split(".")[0]!;
  return isUuid(id) ? id : undefined;
}

/**
 * Deletes the objects under the server's own branch (`<branch>/`) that no `file` row has and that are older than a
 * day: what an upload left behind when saving its row failed. An object whose key isn't exactly the one its row
 * derives (`fileKey`) has no row either. Run daily (`runAccountMaintenance` does); answers how many it deleted.
 *
 * @example
 * const deleted = await sweepOrphanFiles(server, { now: Date.now() });
 */
export async function sweepOrphanFiles(
  server: AccountServer,
  { now = Date.now() }: { now?: number } = {},
): Promise<number> {
  const old = (await server.fileStorage.list(fileKeyPrefix(server.application.branch))).filter(
    ({ lastModified }) => lastModified.getTime() <= now - ORPHAN_AGE_MILLISECONDS,
  );
  const ids = old.map(({ key }) => fileIdOf(key)).filter((id) => id !== undefined);
  const rows =
    ids.length === 0
      ? []
      : await server.database
          .selectFrom("file")
          .select(["id", "branch", "area", "thing", "extension"])
          .where("id", "in", ids)
          .execute();
  const known = new Set(
    rows.map((row) =>
      fileKey({ branch: row.branch, area: row.area, thing: row.thing, fileId: row.id, extension: row.extension }),
    ),
  );
  let deleted = 0;
  for (const { key } of old)
    if (!known.has(key)) {
      await server.fileStorage.remove(key);
      deleted += 1;
    }
  return deleted;
}
