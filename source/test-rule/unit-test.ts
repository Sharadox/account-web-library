import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("a Rule carrying a permanent Ban by default, or another Punishment for a time, each giving its Role", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const spam = await createTestRule(memory.database, { applicationId, identifier: "spam" });
  const again = await createTestRule(memory.database, { applicationId, identifier: "flood" });
  const late = await createTestRule(memory.database, {
    applicationId,
    identifier: "late",
    punishment: "warning",
    seconds: 60,
  });
  expect(again.punishmentId).toBe(spam.punishmentId);
  expect(again.roleId).toBe(spam.roleId);
  const rows = await memory.database
    .selectFrom("rule_punishment")
    .innerJoin("punishment", "punishment.id", "rule_punishment.punishment_id")
    .innerJoin("punishment_role", "punishment_role.punishment_id", "punishment.id")
    .leftJoin("rule_punishment_duration", "rule_punishment_duration.rule_punishment_id", "rule_punishment.id")
    .select(["rule_id", "punishment.identifier", "punishment_role.role_id", "rule_punishment_duration.seconds"])
    .orderBy("punishment.identifier")
    .orderBy("rule_id")
    .execute();
  expect(rows).toEqual([
    { rule_id: spam.id, identifier: "ban", role_id: spam.roleId, seconds: null },
    { rule_id: again.id, identifier: "ban", role_id: spam.roleId, seconds: null },
    { rule_id: late.id, identifier: "warning", role_id: late.roleId, seconds: 60 },
  ]);
  const issued = await issueTestPunishment(memory.database, {
    rule: spam,
    identifierIds: [ana.identifierId],
    contactIds: [ana.contactId],
    createdAt: new Date(0),
    endsAt: new Date(1000),
  });
  const forever = await issueTestPunishment(memory.database, { rule: late });
  expect(
    await memory.database
      .selectFrom("issued_punishment")
      .leftJoin("issued_punishment_end", "issued_punishment_end.issued_punishment_id", "issued_punishment.id")
      .select(["issued_punishment.id", "issued_punishment.created_at", "issued_punishment_end.ends_at"])
      .orderBy("issued_punishment.id")
      .execute(),
  ).toEqual([
    { id: issued, created_at: new Date(0), ends_at: new Date(1000) },
    { id: forever, created_at: expect.any(Date), ends_at: null },
  ]);
  expect(await memory.database.selectFrom("issued_punishment_identifier").select("identifier_id").execute()).toEqual([
    { identifier_id: ana.identifierId },
  ]);
  expect(await memory.database.selectFrom("issued_punishment_contact").select("contact_id").execute()).toEqual([
    { contact_id: ana.contactId },
  ]);
});
