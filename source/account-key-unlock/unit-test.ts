import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAccount } from "@sharadox/end-to-end-encryption-web-library/account-key";
import { wrapAccountKeyWithPasskey } from "@sharadox/end-to-end-encryption-web-library/passkey-key";
import {
  createRecoveryPhrase,
  wrapAccountKeyWithRecoveryPhrase,
} from "@sharadox/end-to-end-encryption-web-library/recovery-phrase";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { answerAccountKey } from "@sharadox/account-web-library/account-key-answer";
import {
  AccountKeyUnlockError,
  lockAccountKey,
  unlockAccountKey,
} from "@sharadox/account-web-library/account-key-unlock";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import type { TestPasskey } from "@sharadox/account-web-library/test-passkey/type";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

// This device's store, in memory (IndexedDB in a browser).
const deviceStore = vi.hoisted(() => {
  const records = new Map<string, unknown>();
  return {
    records,
    writeDeviceRecord: vi.fn(async (record: { accountId: string }) => void records.set(record.accountId, record)),
    readDeviceRecord: vi.fn(async (accountId: string) => records.get(accountId)),
    deleteDeviceRecord: vi.fn(async (accountId: string) => void records.delete(accountId)),
  };
});
vi.mock("@sharadox/end-to-end-encryption-web-library/device-store", () => deviceStore);
const passkeyBrowser = vi.hoisted(() => ({ authenticateWithPasskey: vi.fn() }));
vi.mock("@sharadox/account-web-library/passkey-browser", () => passkeyBrowser);

const ORIGIN = "https://calendar.example.com";
const PRF = new Uint8Array(32).fill(7);
const FREE = { requiresAuthentication: false } as const;
let context: TestServer;
let accountId: string;
let token: string;
let passkey: TestPasskey;
let passkeyId: string;
let phrase: string;
let expected: Awaited<ReturnType<typeof createAccount>>["account"];

/** The product's server: its catch-all route answering what the page asks, with the Access's Bearer token. */
const fetchFake = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const request = new Request(input, init);
  const path = new URL(request.url).pathname.replace("/api/account/key/", "").split("/");
  return answerAccountKey(request, {
    server: context.server,
    path,
    origins: [ORIGIN],
    applicationIdentifier: "calendar",
    parentApplicationIdentifier: "example",
    clientAddress: "192.0.2.1",
  });
});
const options = { origin: ORIGIN, token: "", fetch: fetchFake as typeof fetch };

beforeEach(async () => {
  deviceStore.records.clear();
  context = await createTestServer();
  const { database } = context.server;
  const owner = await createTestAccount(database, "owner");
  const ana = await createTestAccount(database, "ana");
  accountId = ana.accountId;
  await setUpAccountApplication(context.server, { ownerAccountId: owner.accountId });
  const { applicationId } = await setUpSubApplication(context.server, {
    identifier: "calendar",
    parentIdentifier: "example",
    rolePrefix: "calendar",
    // A product declares the account-key Action, so its own Accesses may open the account's keys.
    actions: [{ identifier: "account-key", ways: { create: FREE, read: FREE } }],
    roles: [{ identifier: "calendar-index", actions: { "account-key": ["create", "read"] } }],
  });
  ({ token } = await createAccess(database, { type: "human", accountId, applicationId }));
  options.token = token;
  ({ passkey, passkeyId } = await registerTestPasskey(context.server, accountId));
  const { account, record } = await createAccount({ accountId });
  expected = account;
  phrase = createRecoveryPhrase();
  await createAccountKey(database, {
    accountId,
    ...record,
    recoveryWrappedKey: await wrapAccountKeyWithRecoveryPhrase({ accountKey: account.accountKey, phrase, accountId }),
    passkeyWrap: {
      passkeyId,
      ...(await wrapAccountKeyWithPasskey({ accountKey: account.accountKey, prfOutput: PRF, accountId, passkeyId })),
    },
  });
  passkeyBrowser.authenticateWithPasskey.mockImplementation(async (request: { challenge: string }) => ({
    response: passkey.authenticate(request.challenge),
    prfOutput: PRF,
  }));
});
afterEach(() => context.close());

const reason = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof AccountKeyUnlockError ? error.reason : error;
  }
  return "unlocked";
};

test("a passkey opens the account's keypairs, exactly what the folder client takes as the account's identity", async () => {
  const unlocked = await unlockAccountKey({ method: "passkey", ...options });
  expect(unlocked).toEqual({ identifier: accountId, keypairs: expected.keypairs });
  // Its PRF output stayed here: no request carried it.
  for (const [, init] of fetchFake.mock.calls) expect(String(init?.body ?? "")).not.toContain("prfOutput");
  expect(fetchFake.mock.calls[0]![1]).toMatchObject({ credentials: "include", cache: "no-store" });
  expect(new Headers(fetchFake.mock.calls[0]![1]!.headers).get("authorization")).toBe(`Bearer ${token}`);
  expect(deviceStore.writeDeviceRecord).not.toHaveBeenCalled();
});

test("the recovery phrase opens them too, as typed (any case and spaces); a wrong or invalid one is refused", async () => {
  expect(
    await unlockAccountKey({ method: "recovery-phrase", phrase: `  ${phrase.toUpperCase()} `, ...options }),
  ).toEqual({ identifier: accountId, keypairs: expected.keypairs });
  expect(
    await reason(unlockAccountKey({ method: "recovery-phrase", phrase: createRecoveryPhrase(), ...options })),
  ).toBe("phrase");
  expect(await reason(unlockAccountKey({ method: "recovery-phrase", phrase: "not words", ...options }))).toBe("phrase");
  expect(await reason(unlockAccountKey({ method: "recovery-phrase", ...options }))).toBe("phrase");
  // Without a recovery wrap kept, no phrase opens anything.
  await context.server.database.deleteFrom("account_key_recovery_wrap").execute();
  expect(await reason(unlockAccountKey({ method: "recovery-phrase", phrase, ...options }))).toBe("phrase");
});

test("Keep This Device Unlocked: the device then opens them alone, until locked", async () => {
  expect(await reason(unlockAccountKey({ method: "device", ...options }))).toBe("device");
  await unlockAccountKey({ method: "passkey", keepUnlocked: true, ...options });
  expect(deviceStore.records.size).toBe(1);
  expect(await unlockAccountKey({ method: "device", ...options })).toEqual({
    identifier: accountId,
    keypairs: expected.keypairs,
  });
  await lockAccountKey(options);
  expect(deviceStore.records.size).toBe(0);
  expect(await reason(unlockAccountKey({ method: "device", ...options }))).toBe("device");
});

test("a device record of another Access, or one whose share is gone, opens nothing", async () => {
  await unlockAccountKey({ method: "recovery-phrase", phrase, keepUnlocked: true, ...options });
  const record = deviceStore.records.get(accountId) as { accessId: string };
  deviceStore.records.set(accountId, { ...record, accessId: "01900000-0000-7000-8000-000000000000" });
  expect(await reason(unlockAccountKey({ method: "device", ...options }))).toBe("device");
  deviceStore.records.set(accountId, record);
  await context.server.database.deleteFrom("access_device_share").execute();
  expect(await reason(unlockAccountKey({ method: "device", ...options }))).toBe("device");
});

test("a passkey that can't open the data, a canceled ceremony, and no keys yet are said apart", async () => {
  passkeyBrowser.authenticateWithPasskey.mockImplementationOnce(async (request: { challenge: string }) => ({
    response: passkey.authenticate(request.challenge),
    prfOutput: null,
  }));
  expect(await reason(unlockAccountKey({ method: "passkey", ...options }))).toBe("passkey");
  passkeyBrowser.authenticateWithPasskey.mockImplementationOnce(async (request: { challenge: string }) => ({
    response: passkey.authenticate(request.challenge),
    prfOutput: new Uint8Array(32).fill(9),
  }));
  expect(await reason(unlockAccountKey({ method: "passkey", ...options }))).toBe("passkey");
  // The person closed the ceremony (the browser's NotAllowedError): canceled, said apart from a failing passkey.
  passkeyBrowser.authenticateWithPasskey.mockRejectedValueOnce(new DOMException("closed", "NotAllowedError"));
  expect(await reason(unlockAccountKey({ method: "passkey", ...options }))).toBe("canceled");
  // The passkey app couldn't sign (Proton Pass's UnsupportedAlgorithm, any other failure): passkey.
  passkeyBrowser.authenticateWithPasskey.mockRejectedValueOnce(new Error("AuthenticatorError(38)"));
  expect(await reason(unlockAccountKey({ method: "passkey", ...options }))).toBe("passkey");
  passkeyBrowser.authenticateWithPasskey.mockImplementationOnce(async () => ({ response: {}, prfOutput: PRF }));
  expect(await reason(unlockAccountKey({ method: "passkey", ...options }))).toBe("passkey");
  await context.server.database.deleteFrom("account_key_passkey_wrap").execute();
  expect(await reason(unlockAccountKey({ method: "passkey", ...options }))).toBe("passkey");
  await context.server.database.deleteFrom("account_key").execute();
  expect(await reason(unlockAccountKey({ method: "passkey", ...options }))).toBe("not-set-up");
});

test("without an Access, or when the server refuses, nothing opens", async () => {
  expect(await reason(unlockAccountKey({ method: "passkey", ...options, token: "nope" }))).toBe("access");
  await expect(lockAccountKey({ ...options, token: "nope" })).rejects.toThrow(AccountKeyUnlockError);
  context.server.limits = { difficulty: 1, passkeyAuthenticationsPerAddress: { capacity: 0.5, refillPerSecond: 0 } };
  expect(await reason(unlockAccountKey({ method: "passkey", ...options }))).toBe("refused");
  const offline = vi.fn(async () => new Response("down", { status: 502 }));
  expect(await reason(unlockAccountKey({ method: "passkey", origin: ORIGIN, fetch: offline }))).toBe("refused");
  expect(new AccountKeyUnlockError("refused").message).toBe("refused");
});

test("in a browser it asks the account site with the cookies, in simple requests only (no preflight)", async () => {
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(fetchFake as typeof fetch);
  await expect(unlockAccountKey({ method: "passkey", origin: ORIGIN })).rejects.toThrow(AccountKeyUnlockError);
  spy.mockRestore();
  const sent: RequestInit[] = [];
  const browserFetch = (async (input: string, init: RequestInit) => {
    sent.push(init);
    // The test server takes the Access as a Bearer token in place of the cookie a browser would carry.
    return fetchFake(input, { ...init, headers: { authorization: `Bearer ${token}` } });
  }) as typeof fetch;
  await unlockAccountKey({ method: "passkey", keepUnlocked: true, origin: ORIGIN, fetch: browserFetch });
  expect(sent.length).toBeGreaterThan(3);
  for (const init of sent) {
    // GET, or POST whose body is a string (sent as text/plain), with no header of its own.
    expect(["GET", "POST"]).toContain(init.method);
    expect([...new Headers(init.headers).keys()]).toEqual([]);
    if (init.method === "POST") expect(typeof init.body).toBe("string");
    expect(init.credentials).toBe("include");
  }
});
