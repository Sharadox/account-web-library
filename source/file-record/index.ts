import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { fileKey } from "@sharadox/account-web-library/file-key";
import type { FileFilter, FileRecording, StoredFile } from "@sharadox/account-web-library/file-record/type";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { kindId } from "@sharadox/account-web-library/kind";

/** The id of a media type's `file_type` row, added (as `file-<extension>`) the first time one not seeded is stored. */
const fileTypeId = async (database: Kysely<AccountDatabase>, contentType: string, extension: string) => {
  await sql`insert into file_type (identifier, content_type, extension) values (${`file-${extension}`}, ${contentType}, ${extension})
    on conflict do nothing`.execute(database);
  const { id } = await database
    .selectFrom("file_type")
    .select("id")
    .where("content_type", "=", contentType)
    .executeTakeFirstOrThrow();
  return id;
};

/**
 * Records a file's row before its object is stored (no object is ever left without its row): its branch, area, thing
 * and type are rows of their own, added the first time. Answers its id and the object's key.
 *
 * @example
 * const { fileId, key } = await insertFile(database, { applicationId, branch, area: "account", thing: "avatar", contentType, extension, byteSize });
 */
export async function insertFile(
  database: Kysely<AccountDatabase>,
  { applicationId, branch, area, thing, contentType, extension, byteSize, now = Date.now() }: FileRecording,
): Promise<{ fileId: string; key: string }> {
  const { id } = await database
    .insertInto("file")
    .values({
      application_id: applicationId,
      branch_id: await kindId(database, "branch", branch),
      file_area_id: await kindId(database, "file_area", area),
      file_thing_id: await kindId(database, "file_thing", thing),
      file_type_id: await fileTypeId(database, contentType, extension),
      byte_size: byteSize,
      created_at: new Date(now),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { fileId: id, key: fileKey({ branch, area, thing, fileId: id, extension }) };
}

/**
 * Stored files with their kinds and object keys, oldest first: by id, by branch, or by Application.
 *
 * @example
 * const files = await readFiles(database, { branch: "feature.development" });
 */
export async function readFiles(database: Kysely<AccountDatabase>, filter: FileFilter): Promise<StoredFile[]> {
  if ("fileIds" in filter && filter.fileIds.length === 0) return [];
  let query = database
    .selectFrom("file")
    .innerJoin("branch", "branch.id", "file.branch_id")
    .innerJoin("file_area", "file_area.id", "file.file_area_id")
    .innerJoin("file_thing", "file_thing.id", "file.file_thing_id")
    .innerJoin("file_type", "file_type.id", "file.file_type_id")
    .select([
      "file.id",
      "file.application_id",
      "branch.identifier as branch",
      "file_area.identifier as area",
      "file_thing.identifier as thing",
      "file_type.content_type",
      "file_type.extension",
      "file.byte_size",
      "file.created_at",
    ]);
  if ("fileIds" in filter) query = query.where("file.id", "in", filter.fileIds);
  else if ("branch" in filter) query = query.where(identifierIs("branch.identifier", filter.branch));
  else query = query.where("file.application_id", "=", filter.applicationId);
  const rows = await query.orderBy("file.created_at").orderBy("file.id").execute();
  return rows.map((row) => ({
    fileId: row.id,
    applicationId: row.application_id,
    branch: row.branch,
    area: row.area,
    thing: row.thing,
    contentType: row.content_type,
    extension: row.extension,
    byteSize: row.byte_size,
    createdAt: row.created_at,
    key: fileKey({ branch: row.branch, area: row.area, thing: row.thing, fileId: row.id, extension: row.extension }),
  }));
}

/**
 * Deletes a branch's row, the last step of deleting its files (the database refuses while a file is under it).
 * Answers whether it is gone (true when there was none).
 *
 * @example
 * if (await deleteBranchRow(database, "feature.development")) console.log("done");
 */
export async function deleteBranchRow(database: Kysely<AccountDatabase>, branch: string): Promise<boolean> {
  const left = await database
    .selectFrom("file")
    .innerJoin("branch", "branch.id", "file.branch_id")
    .select("file.id")
    .where(identifierIs("branch.identifier", branch))
    .executeTakeFirst();
  if (left) return false;
  await database.deleteFrom("branch").where(identifierIs("identifier", branch)).execute();
  return true;
}
