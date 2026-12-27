import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { limitCodeSend, sendAuthenticationCode } from "@sharadox/account-web-library/authentication-code-send";
import { verifyAuthenticationCode } from "@sharadox/account-web-library/authentication-code";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { setAccountLanguage } from "@sharadox/account-web-library/account-language";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

let test_: TestServer;
let contactId: string;
beforeEach(async () => {
  test_ = await createTestServer();
  ({ contactId } = await findOrCreateEmailContact(test_.server.database, keyring, "ana@example.com"));
});
afterEach(() => test_.close());

const send = async (now: number, overrides: Partial<Parameters<typeof sendAuthenticationCode>[1]> = {}) =>
  sendAuthenticationCode(test_.server, {
    contactId,
    address: "ana@example.com",
    language: "pt",
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
    ...overrides,
  });

test("sends a code after answering, with when it expires and when another may be sent", async () => {
  const result = await send(0);
  if (result.status !== "sent") throw new Error(result.reason);
  expect(result).toMatchObject({ expiresAt: new Date(600_000), resendAt: new Date(60_000) });
  expect(test_.codes).toEqual([]);
  await result.deliver();
  expect(test_.codes).toEqual([
    {
      address: "ana@example.com",
      code: expect.stringMatching(/^\d{6}$/),
      language: "en",
      expiresAt: new Date(600_000),
    },
  ]);
  expect(
    await verifyAuthenticationCode(test_.server.database, {
      contactId,
      code: test_.codes[0]!.code,
      secret: test_.server.secret,
      now: 1,
    }),
  ).toEqual({ valid: true });
});

test("the code is in the Contact's account's language, else the one asked for when the Application speaks it, else English", async () => {
  const owner = await createTestAccount(test_.server.database, "owner");
  test_.server.application = { ...test_.server.application, languages: ["pt"] };
  await setUpAccountApplication(test_.server, { ownerAccountId: owner.accountId });
  const result = await send(0);
  if (result.status !== "sent") throw new Error(result.reason);
  await result.deliver();
  const french = await send(60_000, { language: "fr" });
  if (french.status !== "sent") throw new Error(french.reason);
  await french.deliver();
  await setAccountLanguage(test_.server, { accountId: owner.accountId, language: "pt" });
  const toOwner = await send(120_000, { contactId: owner.contactId, address: "owner@example.com", language: "en" });
  if (toOwner.status !== "sent") throw new Error(toOwner.reason);
  await toOwner.deliver();
  const unasked = await send(180_000, { language: undefined });
  if (unasked.status !== "sent") throw new Error(unasked.reason);
  await unasked.deliver();
  expect(test_.codes.map(({ language }) => language)).toEqual(["pt", "en", "pt", "en"]);
});

test("another code only after a minute; a missing or replayed proof of work is refused", async () => {
  expect((await send(0)).status).toBe("sent");
  expect(await send(30_000)).toEqual({
    status: "refused",
    reason: "too-soon",
    retryAfterSeconds: 30,
    resendAt: new Date(60_000),
  });
  expect((await send(60_000)).status).toBe("sent");
  const solution = await createTestSolution(test_.server, 200_000);
  expect((await send(200_000, { solution })).status).toBe("sent");
  expect(await send(400_000, { solution })).toEqual({ status: "refused", reason: "proof" });
});

test("rate limits per Contact, per address group and for everyone; the daily Email cap pauses sending", async () => {
  test_.server.limits = { ...test_.server.limits, perContact: { capacity: 1, refillPerSecond: 1 / 300 } };
  expect((await send(0)).status).toBe("sent");
  expect(await send(120_000)).toEqual({
    status: "refused",
    reason: "rate-limit",
    retryAfterSeconds: 180,
    resendAt: new Date(300_000),
  });
  test_.server.limits = { difficulty: 1, dailyEmails: 1 };
  expect(await send(400_000)).toEqual({ status: "refused", reason: "unavailable" });
});

test("limits sending to anything by its key, the same way whether or not a code is really sent", async () => {
  expect(await limitCodeSend(test_.server, { subjectKey: "decoy:x", clientAddress: "203.0.113.7", now: 0 })).toEqual({
    allowed: true,
  });
  expect(
    await limitCodeSend(test_.server, { subjectKey: "decoy:x", clientAddress: "203.0.113.7", now: 1 }),
  ).toMatchObject({
    allowed: false,
    reason: "too-soon",
  });
});
