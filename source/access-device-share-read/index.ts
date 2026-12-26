import { DEVICE_SHARE_ENCRYPTION } from "@sharadox/account-web-library/access-device-share-create";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";
import { decryptSecret } from "@sharadox/account-web-library/secret-encrypt";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * The device share of an Access (base64url), for that Access only: pass the id of the Access the request's own token
 * gives. Undefined when it has none.
 *
 * @example
 * const share = await readAccessDeviceShare(server, { accessId: access.id });
 */
export async function readAccessDeviceShare(
  server: AccountServer,
  { accessId }: { accessId: string },
): Promise<string | undefined> {
  if (!isUuid(accessId)) return undefined;
  const row = await server.database
    .selectFrom("access_device_share")
    .select("share_ciphertext")
    .where("access_id", "=", accessId)
    .executeTakeFirst();
  if (!row) return undefined;
  const share = decryptSecret(row.share_ciphertext, deriveSecret(server.secret, DEVICE_SHARE_ENCRYPTION));
  return Buffer.from(share).toString("base64url");
}
