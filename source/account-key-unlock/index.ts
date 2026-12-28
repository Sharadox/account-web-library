import { openAccount } from "@sharadox/end-to-end-encryption-web-library/account-key";
import {
  createDeviceKey,
  unwrapAccountKeyOnDevice,
  wrapAccountKeyForDevice,
} from "@sharadox/end-to-end-encryption-web-library/device-key";
import {
  deleteDeviceRecord,
  readDeviceRecord,
  writeDeviceRecord,
} from "@sharadox/end-to-end-encryption-web-library/device-store";
import { unwrapAccountKeyWithPasskey } from "@sharadox/end-to-end-encryption-web-library/passkey-key";
import { unwrapAccountKeyWithRecoveryPhrase } from "@sharadox/end-to-end-encryption-web-library/recovery-phrase";
import type { AccountKey } from "@sharadox/account-web-library/account-key-read/type";
import type {
  AccountKeyRouteOptions,
  AccountKeyUnlockOptions,
  AccountKeyUnlockReason,
  UnlockedAccountKey,
} from "@sharadox/account-web-library/account-key-unlock/type";
import { authenticateWithPasskey } from "@sharadox/account-web-library/passkey-browser";

/**
 * Why `unlockAccountKey` or `lockAccountKey` opened nothing (`reason`).
 *
 * @example
 * try { await unlockAccountKey({ method: "device", origin }); } catch (error) {
 *   if (error instanceof AccountKeyUnlockError && error.reason === "device") showLockedScreen();
 * }
 */
export class AccountKeyUnlockError extends Error {
  readonly reason: AccountKeyUnlockReason;
  constructor(reason: AccountKeyUnlockReason) {
    super(reason);
    this.name = "AccountKeyUnlockError";
    this.reason = reason;
  }
}

/** Who is unlocking, and the account's keys. */
interface KeyRead {
  accountId: string;
  accessId: string;
  key: AccountKey | null;
}

/** Calls one of the product's `/api/account/key/…` routes: its result, or throws why not. */
async function call<Result>(
  { origin, token, fetch: send = globalThis.fetch }: AccountKeyRouteOptions,
  path: string,
  body?: unknown,
): Promise<Result> {
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  const response = await send(`${origin}/api/account/key/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    credentials: "include",
    cache: "no-store",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const answer = (await response.json().catch(() => null)) as
    { status: "done"; result: Result } | { status: "refused"; reason: string } | null;
  if (answer?.status === "done") return answer.result;
  throw new AccountKeyUnlockError(response.status === 401 ? "access" : "refused");
}

/** Runs a step whose failure means one reason (a canceled ceremony, a key that doesn't open). */
async function failingAs<Result>(reason: AccountKeyUnlockReason, step: () => Promise<Result>): Promise<Result> {
  try {
    return await step();
  } catch {
    throw new AccountKeyUnlockError(reason);
  }
}

/** The account key, opened by the method asked. */
async function openAccountKey(options: AccountKeyUnlockOptions, read: KeyRead, key: AccountKey): Promise<Uint8Array> {
  const { accountId, accessId } = read;
  if (options.method === "recovery-phrase")
    return failingAs("phrase", () =>
      unwrapAccountKeyWithRecoveryPhrase({
        wrappedKey: key.recoveryWrappedKey ?? "",
        phrase: options.phrase ?? "",
        accountId,
      }),
    );
  if (options.method === "device") {
    const record = await readDeviceRecord(accountId);
    if (!record || record.accessId !== accessId) throw new AccountKeyUnlockError("device");
    const { share } = await call<{ share: string | null }>(options, "device-share/read");
    if (share === null) throw new AccountKeyUnlockError("device");
    return failingAs("device", () =>
      unwrapAccountKeyOnDevice({
        wrappedKey: record.wrappedKey,
        share,
        deviceKey: record.deviceKey,
        accountId,
        accessId,
      }),
    );
  }
  const { options: request } = await call<{ options: Parameters<typeof authenticateWithPasskey>[0] }>(
    options,
    "passkey/authentication/start",
    {},
  );
  // A closed ceremony is the browser's NotAllowedError; anything else thrown is the passkey app failing (an algorithm
  // it can't sign with, for one). The authenticator's own error is never passed on: it may say too much.
  const { response, prfOutput } = await authenticateWithPasskey(request).catch((error: unknown) => {
    throw new AccountKeyUnlockError(
      error instanceof Error && error.name === "NotAllowedError" ? "canceled" : "passkey",
    );
  });
  const { passkeyId } = await failingAs("passkey", () =>
    call<{ passkeyId: string }>(options, "passkey/authentication/verify", { response }),
  );
  const wrap = key.passkeyWraps.find((one) => one.passkeyId === passkeyId);
  if (!wrap || !prfOutput) throw new AccountKeyUnlockError("passkey");
  return failingAs("passkey", () =>
    unwrapAccountKeyWithPasskey({ salt: wrap.salt, wrappedKey: wrap.wrappedKey, prfOutput, accountId, passkeyId }),
  );
}

/**
 * Opens the signed-in account's end-to-end keys in this browser, on a product of the domain (`calendar.<domain>`) or
 * the account site, through the account site's `/api/account/key/…` routes on the same branch (`answerAccountKey`,
 * cross-origin, with the browser's cookies, in simple requests only, so no preflight): with a passkey of the account's (its PRF
 * output never leaves the browser), its recovery phrase, or this device kept unlocked. The private keys are checked
 * against the public keys the server gave, so a server can't swap them. With `keepUnlocked`, this device keeps the
 * key wrapped for this sign-in (half on the device, half with the server, for this Access only), so `device` opens it
 * next time, until `lockAccountKey` or Sign Out. `identifier` is the account's id (stable, unlike its Identifier).
 * Throws `AccountKeyUnlockError` with why not.
 *
 * @example
 * const origin = accountSiteAddress(location.origin);
 * const { identifier, keypairs } = await unlockAccountKey({ method: "passkey", keepUnlocked: true, origin });
 * const client = createFolderClient({ address: location.origin, identity: { kind: "account", identifier, keypairs } });
 */
export async function unlockAccountKey(options: AccountKeyUnlockOptions): Promise<UnlockedAccountKey> {
  const read = await call<KeyRead>(options, "read");
  const { key, accountId, accessId } = read;
  if (!key) throw new AccountKeyUnlockError("not-set-up");
  const accountKey = await openAccountKey(options, read, key);
  const account = await openAccount({ record: key, accountKey, accountId });
  if (options.keepUnlocked && options.method !== "device") {
    const deviceKey = await createDeviceKey();
    const { share, wrappedKey } = await wrapAccountKeyForDevice({ accountKey, deviceKey, accountId, accessId });
    await call(options, "device-share/create", { share });
    await writeDeviceRecord({ accountId, accessId, deviceKey, wrappedKey });
  }
  return { identifier: accountId, keypairs: account.keypairs };
}

/**
 * Locks this device: forgets its kept-unlocked key for the signed-in account (Lock This Device, before Sign Out).
 * The keys in memory go with the page; the account's other devices stay as they are.
 *
 * @example
 * await lockAccountKey({ origin: accountSiteAddress(location.origin) });
 */
export async function lockAccountKey(options: AccountKeyRouteOptions): Promise<void> {
  const { accountId } = await call<KeyRead>(options, "read");
  await deleteDeviceRecord(accountId);
}
