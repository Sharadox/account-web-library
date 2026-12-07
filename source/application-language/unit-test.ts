import { afterEach, beforeEach, expect, test } from "vitest";
import {
  setOwnedApplicationLanguages,
  listApplicationLanguages,
  readApplicationLanguages,
  setApplicationLanguages,
} from "@sharadox/account-web-library/application-language";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("an Application speaks English and the languages it declares, English and Portuguese, each a table of its own", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  const stored = async () => ({
    english: await database.selectFrom("application_language_english").select("application_id").execute(),
    portuguese: await database.selectFrom("application_language_portuguese").select("application_id").execute(),
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en"]);
  expect(await setApplicationLanguages(database, { applicationId, languages: ["PT"] })).toEqual({
    set: true,
    languages: ["en", "pt"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "pt"]);
  expect(await stored()).toEqual({
    english: [{ application_id: applicationId }],
    portuguese: [{ application_id: applicationId }],
  });
  expect(await setApplicationLanguages(database, { applicationId, languages: ["en"] })).toEqual({
    set: true,
    languages: ["en"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en"]);
  expect(await stored()).toEqual({ english: [{ application_id: applicationId }], portuguese: [] });
});

test("a language other than English or Portuguese is refused, and nothing changes", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  await setApplicationLanguages(database, { applicationId, languages: ["pt"] });
  for (const languages of [["fr"], ["pt", "Portuguese"]])
    expect(await setApplicationLanguages(database, { applicationId, languages })).toEqual({
      set: false,
      reason: "language-invalid",
    });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "pt"]);
});

test("its owner reads and changes an Application's languages; anyone else gets nothing", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const bea = await createTestAccount(database, "bea");
  const applicationId = await createTestApplication(database, ana.accountId);
  const asAna = { actorAccountId: ana.accountId, applicationId };
  const asBea = { actorAccountId: bea.accountId, applicationId };
  expect(await setOwnedApplicationLanguages(database, { ...asAna, languages: ["pt-PT"] })).toEqual({
    set: true,
    languages: ["en", "pt"],
  });
  expect(await readApplicationLanguages(database, asAna)).toEqual(["en", "pt"]);
  expect(await readApplicationLanguages(database, asBea)).toBeUndefined();
  expect(await setOwnedApplicationLanguages(database, { ...asBea, languages: [] })).toEqual({
    set: false,
    reason: "application-owner",
  });
  expect(await readApplicationLanguages(database, asAna)).toEqual(["en", "pt"]);
});
