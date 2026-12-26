import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { findLanguage, listLanguages } from "@sharadox/account-web-library/language-list";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("the languages the account system has: English first, then the others in order", async () => {
  expect(await listLanguages(memory.database)).toEqual(["en", "pt"]);
  await memory.database
    .insertInto("language")
    .values([{ identifier: "fr" }, { identifier: "de" }])
    .execute();
  expect(await listLanguages(memory.database)).toEqual(["en", "de", "fr", "pt"]);
});

test("a requested language's row: itself, else its base language; none for one the account system hasn't", async () => {
  const portuguese = await memory.database
    .selectFrom("language")
    .select(["id", "identifier"])
    .where("identifier", "=", "pt")
    .executeTakeFirstOrThrow();
  expect(await findLanguage(memory.database, "PT")).toEqual(portuguese);
  expect(await findLanguage(memory.database, "pt-PT")).toEqual(portuguese);
  await memory.database.insertInto("language").values({ identifier: "pt-br" }).execute();
  expect(await findLanguage(memory.database, "pt-BR")).toMatchObject({ identifier: "pt-br" });
  for (const requested of ["fr", "fr-FR", "Portuguese", ""])
    expect(await findLanguage(memory.database, requested)).toBeUndefined();
});
