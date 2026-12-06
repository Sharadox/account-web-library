import { afterEach, beforeEach, expect, test } from "vitest";
import { listApplicationLanguages, setApplicationLanguages } from "@sharadox/account-web-library/application-language";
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
  expect(await setApplicationLanguages(database, { applicationId, languages: ["PT-pt", "fr"] })).toEqual({
    set: true,
    languages: ["en", "fr", "pt-PT"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "fr", "pt-PT"]);
  expect(await setApplicationLanguages(database, { applicationId, languages: ["pt-PT", "en"] })).toEqual({
    set: true,
    languages: ["en", "pt-PT"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "pt-PT"]);
  expect(await database.selectFrom("language").select("identifier").orderBy("identifier").execute()).toEqual([
    { identifier: "en" },
    { identifier: "fr" },
    { identifier: "pt-PT" },
  ]);
});

test("a language that isn't BCP 47 is refused, and nothing changes", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  await setApplicationLanguages(database, { applicationId, languages: ["pt-PT"] });
  expect(await setApplicationLanguages(database, { applicationId, languages: ["fr", "Portuguese"] })).toEqual({
    set: false,
    reason: "language-invalid",
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "pt-PT"]);
});
