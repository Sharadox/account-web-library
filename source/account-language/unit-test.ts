import { afterEach, beforeEach, expect, test } from "vitest";
import {
  accountLanguage,
  contactLanguage,
  readAccountLanguage,
  serverLanguages,
  setAccountLanguage,
  supportedLanguage,
} from "@sharadox/account-web-library/account-language";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

/** The test server's Application, speaking English and Portuguese. */
const bilingual = async (ownerAccountId: string) => {
  context.server.application = { ...context.server.application, languages: ["pt"] };
  return setUpAccountApplication(context.server, { ownerAccountId });
};

test("without its Application set up, the server speaks only English", async () => {
  const { server } = context;
  expect(await serverLanguages(server)).toEqual(["en"]);
  expect(await supportedLanguage(server, "pt-PT")).toBe("en");
  expect(await supportedLanguage(server)).toBe("en");
});

test("a requested language, else its base language, when the server's Application speaks it, else English", async () => {
  const { server } = context;
  const { accountId } = await createTestAccount(server.database, "ana");
  await bilingual(accountId);
  expect(await serverLanguages(server)).toEqual(["en", "pt"]);
  expect(await supportedLanguage(server, "PT")).toBe("pt");
  expect(await supportedLanguage(server, "pt-PT")).toBe("pt");
  expect(await supportedLanguage(server, "en-GB")).toBe("en");
  expect(await supportedLanguage(server, "fr")).toBe("en");
  expect(await supportedLanguage(server, "not a language")).toBe("en");
});

test("an account has one language, English until it chooses one its Application speaks", async () => {
  const { server } = context;
  const { accountId } = await createTestAccount(server.database, "ana");
  await bilingual(accountId);
  expect(await readAccountLanguage(server, { accountId })).toEqual({ chosen: null, language: "en" });
  expect(await setAccountLanguage(server, { accountId, language: "fr" })).toEqual({
    changed: false,
    reason: "language-unsupported",
  });
  expect(await setAccountLanguage(server, { accountId, language: "pt-PT" })).toEqual({ changed: true });
  expect(await readAccountLanguage(server, { accountId })).toEqual({ chosen: "pt", language: "pt" });
  expect(await accountLanguage(server, { accountId })).toBe("pt");
  expect(await database(server).selectFrom("account_language_portuguese").select("account_id").execute()).toEqual([
    { account_id: accountId },
  ]);
  expect(await setAccountLanguage(server, { accountId, language: "en" })).toEqual({ changed: true });
  // At most one language: choosing another moves the account to its table.
  expect(await database(server).selectFrom("account_language_english").select("account_id").execute()).toEqual([
    { account_id: accountId },
  ]);
  expect(await database(server).selectFrom("account_language_portuguese").select("account_id").execute()).toEqual([]);
  await expect(
    database(server).insertInto("account_language_portuguese").values({ account_id: accountId }).execute(),
  ).rejects.toThrow("account has 2 type rows (at-most-one)");
  expect(await accountLanguage(server, { accountId })).toBe("en");
});

test("a chosen language the Application no longer speaks falls back to English", async () => {
  const { server } = context;
  const { accountId } = await createTestAccount(server.database, "ana");
  await bilingual(accountId);
  await setAccountLanguage(server, { accountId, language: "pt" });
  server.application = { ...server.application, languages: [] };
  await setUpAccountApplication(server, { ownerAccountId: accountId });
  expect(await readAccountLanguage(server, { accountId })).toEqual({ chosen: "pt", language: "en" });
});

test("a Contact is written to in its account's language, or else the one asked for when it has none", async () => {
  const { server } = context;
  const { accountId, contactId } = await createTestAccount(server.database, "ana");
  await bilingual(accountId);
  expect(await contactLanguage(server, { contactId, requested: "pt-PT" })).toBe("en");
  await setAccountLanguage(server, { accountId, language: "pt" });
  expect(await contactLanguage(server, { contactId, requested: "en" })).toBe("pt");
  const stranger = await findOrCreateEmailContact(server.database, "stranger@example.com");
  expect(await contactLanguage(server, { contactId: stranger.contactId, requested: "pt-PT" })).toBe("pt");
  expect(await contactLanguage(server, { contactId: stranger.contactId })).toBe("en");
});

const database = (server: TestServer["server"]) => server.database;
