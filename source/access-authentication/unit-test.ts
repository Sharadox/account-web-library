import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-create";
import {
  AUTHENTICATION_FRESHNESS_SECONDS,
  isRecentlyAuthenticated,
  markAccessAuthenticated,
} from "@sharadox/account-web-library/access-authentication";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an Authentication completed on an Access counts for 10 minutes", async () => {
  expect(AUTHENTICATION_FRESHNESS_SECONDS).toBe(600);
  const ana = await createTestAccount(memory.database, "ana");
  const access = await createAccess(memory.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(memory.database, ana.accountId),
  });
  const before = await readAccess(memory.database, { applicationIdentifier: "example", token: access.token });
  expect(isRecentlyAuthenticated(before!, 0)).toBe(false);
  await markAccessAuthenticated(memory.database, { accessId: access.accessId, now: 1_000 });
  const after = await readAccess(memory.database, { applicationIdentifier: "example", token: access.token });
  expect(after!.authenticatedAt).toEqual(new Date(1_000));
  expect(isRecentlyAuthenticated(after!, 601_000)).toBe(true);
  expect(isRecentlyAuthenticated(after!, 601_001)).toBe(false);
  await markAccessAuthenticated(memory.database, { accessId: access.accessId });
  expect(
    isRecentlyAuthenticated(
      (await readAccess(memory.database, { applicationIdentifier: "example", token: access.token }))!,
    ),
  ).toBe(true);
});
