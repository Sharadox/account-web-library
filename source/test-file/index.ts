import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { insertFile } from "@sharadox/account-web-library/file-record";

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
  const { fileId: id, key } = await insertFile(server.database, {
    applicationId,
    branch,
    area: "account",
    thing: "avatar",
    contentType: "image/png",
    extension: "png",
    byteSize: 3,
  });
  if (accountId)
    await server.database.insertInto("account_avatar").values({ account_id: accountId, file_id: id }).execute();
  await server.fileStorage.put(key, new Uint8Array([1, 2, 3]), "image/png");
  return { fileId: id, key };
}
