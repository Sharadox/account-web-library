import { afterEach, beforeEach, expect, test } from "vitest";
import {
  setOwnedApplicationLanguages,
  listApplicationLanguages,
  readApplicationLanguages,
  setApplicationLanguages,
} from "@sharadox/account-web-library/application-language";
import { addLanguage } from "@sharadox/account-web-library/language-add";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("an Application speaks English and the languages it declares, rows linking it to the language table", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  const stored = async () =>
    (
      await database
        .selectFrom("application_language")
        .innerJoin("language", "language.id", "application_language.language_id")
        .select(["application_language.application_id", "language.identifier"])
        .orderBy("language.identifier")
        .execute()
    ).map(({ application_id, identifier }) => `${identifier} ${application_id === applicationId}`);
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en"]);
  expect(await setApplicationLanguages(database, { applicationId, languages: ["PT"] })).toEqual({
    set: true,
    languages: ["en", "pt"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "pt"]);
  expect(await stored()).toEqual(["en true", "pt true"]);
  expect(await setApplicationLanguages(database, { applicationId, languages: ["en"] })).toEqual({
    set: true,
    languages: ["en"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en"]);
  expect(await stored()).toEqual(["en true"]);
});

test("a language the account system hasn't is refused, and nothing changes; once added, any is spoken", async () => {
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
  await addLanguage(database, { identifier: "fr" });
  expect(await setApplicationLanguages(database, { applicationId, languages: ["fr-FR", "pt"] })).toEqual({
    set: true,
    languages: ["en", "fr", "pt"],
  });
  expect(await listApplicationLanguages(database, { applicationId })).toEqual(["en", "fr", "pt"]);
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
