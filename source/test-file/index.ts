import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { fileKey } from "@sharadox/account-web-library/file-key";

/**
 * For tests: a 3-byte PNG file of an Application, its row and its object, under `account/avatar` on the server's
 * branch (or `branch`), and the Avatar of `accountId` when given. Answers its id and key.
 *
 * @example
 * const { fileId, key } = await createTestFile(server, { applicationId, accountId: ana.accountId });
 */
export async function createTestFile(
  server: AccountServer,
  {
    applicationId,
    branch = server.application.branch,
    accountId,
  }: { applicationId: string; branch?: string; accountId?: string },
): Promise<{ fileId: string; key: string }> {
  const { id } = await server.database
    .insertInto("file")
    .values({
      application_id: applicationId,
      branch,
      area: "account",
      thing: "avatar",
      extension: "png",
      content_type: "image/png",
      byte_size: 3,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (accountId)
    await server.database.insertInto("account_avatar").values({ account_id: accountId, file_id: id }).execute();
  const key = fileKey({ branch, area: "account", thing: "avatar", fileId: id, extension: "png" });
  await server.fileStorage.put(key, new Uint8Array([1, 2, 3]), "image/png");
  return { fileId: id, key };
}
