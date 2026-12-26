import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { findIdentifierRowId, identifierRowId } from "@sharadox/account-web-library/identifier-row";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("a Communication's or a branch's row is added the first time it is used, then found without regard to case", async () => {
  const id = await identifierRowId(memory.database, "branch", "feature.development");
  expect(await identifierRowId(memory.database, "branch", "feature.development")).toBe(id);
  expect(await findIdentifierRowId(memory.database, "branch", "Feature.Development")).toBe(id);
  expect(await memory.database.selectFrom("branch").select("identifier").execute()).toEqual([
    { identifier: "feature.development" },
  ]);
  expect(await findIdentifierRowId(memory.database, "communication", "contact-added")).toMatch(/^[0-9a-f-]{36}$/);
  // A new Communication goes on every type.
  const newsletter = await identifierRowId(memory.database, "communication", "newsletter");
  for (const table of ["communication_application", "communication_contact"] as const)
    expect(
      await memory.database
        .selectFrom(table)
        .select("communication_id")
        .where("communication_id", "=", newsletter)
        .execute(),
    ).toHaveLength(1);
});

test("a row that isn't there is undefined when only looked for", async () => {
  expect(await findIdentifierRowId(memory.database, "communication", "welcome")).toBeUndefined();
});
