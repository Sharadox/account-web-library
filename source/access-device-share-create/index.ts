import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { RANDOM_KEY_SHAPE } from "@sharadox/account-web-library/encrypted-value-shape";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";
import { encryptSecret } from "@sharadox/account-web-library/secret-encrypt";

/** The purpose the key that encrypts device shares is derived for. */
export const DEVICE_SHARE_ENCRYPTION = "device-share";

/**
 * Keeps the device share of an Access ("Keep This Device Unlocked": 32 random bytes from the browser, half of what
 * opens the account key on that device), encrypted with a key derived from the server's root secret; a new share
 * replaces the old. It goes with its Access, so signing out (or Sign Out from another device) locks that device for
 * good. Only the Access itself may set it: pass the id of the Access the request's own token gives.
 *
 * @example
 * await createAccessDeviceShare(server, { accessId: access.id, share });
 */
export async function createAccessDeviceShare(
  server: AccountServer,
  { accessId, share, now = Date.now() }: { accessId: string; share: string; now?: number },
): Promise<{ created: true } | { created: false; reason: "invalid" }> {
  if (!RANDOM_KEY_SHAPE.safeParse(share).success) return { created: false, reason: "invalid" };
  const shareCiphertext = encryptSecret(
    new Uint8Array(Buffer.from(share, "base64url")),
    deriveSecret(server.secret, DEVICE_SHARE_ENCRYPTION),
  );
  await server.database
    .insertInto("access_device_share")
    .values({ access_id: accessId, share_ciphertext: shareCiphertext, created_at: new Date(now) })
    .onConflict((conflict) => conflict.column("access_id").doUpdateSet({ share_ciphertext: shareCiphertext }))
    .execute();
  return { created: true };
}
