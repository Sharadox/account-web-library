import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { addLanguage } from "@sharadox/account-web-library/language-add";
import { listLanguages } from "@sharadox/account-web-library/language-list";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("a new language is one more row, by its identifier in lowercase; adding it again changes nothing", async () => {
  expect(await addLanguage(memory.database, { identifier: "FR" })).toEqual({ added: true, identifier: "fr" });
  expect(await addLanguage(memory.database, { identifier: "fr" })).toEqual({ added: true, identifier: "fr" });
  expect(await addLanguage(memory.database, { identifier: "pt-BR" })).toEqual({ added: true, identifier: "pt-br" });
  expect(await listLanguages(memory.database)).toEqual(["en", "fr", "pt", "pt-br"]);
});

test("anything but a BCP 47 identifier is refused, and nothing changes", async () => {
  for (const identifier of ["Portuguese", "", "pt_PT"])
    expect(await addLanguage(memory.database, { identifier })).toEqual({ added: false, reason: "language-invalid" });
  expect(await listLanguages(memory.database)).toEqual(["en", "pt"]);
});
