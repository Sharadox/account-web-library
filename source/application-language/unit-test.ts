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

test("an Application speaks English and the languages it declares; declaring again replaces them", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en"]);
  expect(await setApplicationLanguages(database, { applicationId, languages: ["PT", "fr"] })).toEqual({
    set: true,
    languages: ["en", "fr", "pt"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "fr", "pt"]);
  expect(await setApplicationLanguages(database, { applicationId, languages: ["pt", "en"] })).toEqual({
    set: true,
    languages: ["en", "pt"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "pt"]);
  expect(await database.selectFrom("language").select("identifier").orderBy("identifier").execute()).toEqual([
    { identifier: "en" },
    { identifier: "fr" },
    { identifier: "pt" },
  ]);
});

test("a language that isn't BCP 47 is refused, and nothing changes", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  await setApplicationLanguages(database, { applicationId, languages: ["pt"] });
  expect(await setApplicationLanguages(database, { applicationId, languages: ["fr", "Portuguese"] })).toEqual({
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
    languages: ["en", "pt-PT"],
  });
  expect(await readApplicationLanguages(database, asAna)).toEqual(["en", "pt-PT"]);
  expect(await readApplicationLanguages(database, asBea)).toBeUndefined();
  expect(await setOwnedApplicationLanguages(database, { ...asBea, languages: [] })).toEqual({
    set: false,
    reason: "application-owner",
  });
  expect(await readApplicationLanguages(database, asAna)).toEqual(["en", "pt-PT"]);
});
