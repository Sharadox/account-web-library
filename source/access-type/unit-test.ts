import { expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { ACCESS_TYPES, accessTypeOf, accessTypeTable, isAccessType } from "@sharadox/account-web-library/access-type";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

test("every Access is human, artificial-intelligence or application, in this order", () => {
  expect(ACCESS_TYPES).toEqual(["human", "artificial-intelligence", "application"]);
  for (const type of ACCESS_TYPES) expect(isAccessType(type)).toBe(true);
  for (const value of ["Human", "robot", "", undefined, null, 1]) expect(isAccessType(value)).toBe(false);
});

test("each type is a table of its own", () => {
  expect(ACCESS_TYPES.map(accessTypeTable)).toEqual([
    "access_human",
    "access_artificial_intelligence",
    "access_application",
  ]);
});

test("an Access's type is read from the table that has its row", async () => {
  const memory = await createTestAccountDatabase();
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  for (const type of ACCESS_TYPES)
    await createAccess(memory.database, { type, accountId: ana.accountId, applicationId });
  const rows = await memory.database
    .selectFrom("access")
    .select(accessTypeOf("access.id").as("type"))
    .orderBy("access.id")
    .execute();
  expect(rows.map(({ type }) => type)).toEqual(ACCESS_TYPES);
  await memory.close();
});
