import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { fileKey } from "@sharadox/account-web-library/file-key";
import type { FileFilter, FileRecording, StoredFile } from "@sharadox/account-web-library/file-record/type";
import { identifierIs } from "@sharadox/account-web-library/identifier-match";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { FILE_TYPES, FILE_USES } from "@sharadox/account-web-library/file-type";
import { identifierRowId } from "@sharadox/account-web-library/identifier-row";

/**
 * Records a file's row before its object is stored (no object is ever left without its row), all at once: its branch
 * (a row of its own, added the first time), a row of its use's table (`file_account_avatar`) and one of its type's
 * (`file_png`; the type gives the object's extension). Throws for a media type or a use without a table of its own
 * (`FILE_TYPES`, `FILE_USES`), storing nothing. Answers its id and the object's key.
 *
 * @example
 * const { fileId, key } = await insertFile(database, { applicationId, branch, area: "account", thing: "avatar", contentType, byteSize });
 */
export async function insertFile(
  database: Kysely<AccountDatabase>,
  { applicationId, branch, area, thing, contentType, byteSize, now = Date.now() }: FileRecording,
): Promise<{ fileId: string; key: string }> {
  const type = FILE_TYPES.find((one) => one.contentType === contentType);
  if (!type) throw new Error(`${contentType} is no type of file the account system stores`);
  const use = FILE_USES.find((one) => one.area === area && one.thing === thing);
  if (!use) throw new Error(`${area}/${thing} is no use of files the account system stores`);
  return inTransaction(database, async (transaction) => {
    const { id } = await transaction
      .insertInto("file")
      .values({
        application_id: applicationId,
        branch_id: await identifierRowId(transaction, "branch", branch),
        byte_size: byteSize,
        created_at: new Date(now),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    for (const table of [use.table, type.table])
      await transaction
        .insertInto(table)
        .values({ file_id: id, created_at: new Date(now) })
        .execute();
    return { fileId: id, key: fileKey({ branch, area, thing, fileId: id, extension: type.extension }) };
  });
}

/** An SQL expression for the identifier of the row of `tables` (`FILE_TYPES` or `FILE_USES`) a file has. */
const typeOf = <Row extends { table: string }>(rows: readonly Row[], name: (row: Row) => string) =>
  sql<string>`case ${sql.join(
    rows.map(
      (row) => sql`when exists (select 1 from ${sql.table(row.table)} where file_id = file.id) then ${name(row)}`,
    ),
    sql` `,
  )} end`;

/**
 * Stored files with their use, type and object keys, oldest first: by id, by branch, or by Application.
 *
 * @example
 * const files = await readFiles(database, { branch: "feature.development" });
 */
export async function readFiles(database: Kysely<AccountDatabase>, filter: FileFilter): Promise<StoredFile[]> {
  if ("fileIds" in filter && filter.fileIds.length === 0) return [];
  let query = database
    .selectFrom("file")
    .innerJoin("branch", "branch.id", "file.branch_id")
    .select([
      "file.id",
      "file.application_id",
      "branch.identifier as branch",
      typeOf(FILE_USES, ({ table }) => table).as("use"),
      typeOf(FILE_TYPES, ({ table }) => table).as("type"),
      "file.byte_size",
      "file.created_at",
    ]);
  if ("fileIds" in filter) query = query.where("file.id", "in", filter.fileIds);
  else if ("branch" in filter) query = query.where(identifierIs("branch.identifier", filter.branch));
  else query = query.where("file.application_id", "=", filter.applicationId);
  const rows = await query.orderBy("file.created_at").orderBy("file.id").execute();
  return rows.map((row) => {
    const { area, thing } = FILE_USES.find(({ table }) => table === row.use)!;
    const { contentType, extension } = FILE_TYPES.find(({ table }) => table === row.type)!;
    return {
      fileId: row.id,
      applicationId: row.application_id,
      branch: row.branch,
      area,
      thing,
      contentType,
      extension,
      byteSize: row.byte_size,
      createdAt: row.created_at,
      key: fileKey({ branch: row.branch, area, thing, fileId: row.id, extension }),
    };
  });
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
