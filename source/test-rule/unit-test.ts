import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestRule } from "@sharadox/account-web-library/test-rule";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("a Rule carrying a permanent Ban by default, or a Punishment of another type for a time", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const spam = await createTestRule(memory.database, { applicationId, identifier: "spam" });
  const late = await createTestRule(memory.database, {
    applicationId,
    identifier: "late",
    type: "warning",
    seconds: 60,
  });
  const rows = await memory.database
    .selectFrom("rule_punishment")
    .innerJoin("punishment_type", "punishment_type.id", "rule_punishment.punishment_type_id")
    .select(["rule_id", "punishment_type_id", "punishment_type.identifier", "duration_seconds"])
    .orderBy("punishment_type.identifier")
    .execute();
  expect(rows).toEqual([
    { rule_id: spam.id, punishment_type_id: spam.punishment_type_id, identifier: "ban", duration_seconds: null },
    { rule_id: late.id, punishment_type_id: late.punishment_type_id, identifier: "warning", duration_seconds: 60 },
  ]);
});
