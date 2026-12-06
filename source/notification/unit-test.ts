import { afterEach, beforeEach, expect, test } from "vitest";
import { disableCommunication } from "@sharadox/account-web-library/communication-disabled";
import {
  createNotification,
  deleteNotification,
  listNotifications,
  markNotificationRead,
} from "@sharadox/account-web-library/notification";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("Notifications are unread, then read, then really deleted; newest first", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const first = await createNotification(database, { accountId, identifier: "contact-added", now: 1_000 });
  const second = await createNotification(database, { accountId, identifier: "punishment-issued", now: 2_000 });
  if (!first.created || !second.created) throw new Error("not created");
  expect(await listNotifications(database, { accountId })).toEqual([
    { id: second.notificationId, identifier: "punishment-issued", createdAt: new Date(2_000), readAt: null },
    { id: first.notificationId, identifier: "contact-added", createdAt: new Date(1_000), readAt: null },
  ]);
  expect(await markNotificationRead(database, { accountId, notificationId: first.notificationId, now: 3_000 })).toEqual(
    { read: true },
  );
  expect(await markNotificationRead(database, { accountId, notificationId: first.notificationId, now: 4_000 })).toEqual(
    { read: true },
  );
  expect((await listNotifications(database, { accountId }))[1]!.readAt).toEqual(new Date(3_000));
  expect(await deleteNotification(database, { accountId, notificationId: first.notificationId })).toEqual({
    deleted: true,
  });
  expect(await database.selectFrom("notification_read").selectAll().execute()).toEqual([]);
  expect((await listNotifications(database, { accountId })).map(({ identifier }) => identifier)).toEqual([
    "punishment-issued",
  ]);
  expect((await createNotification(database, { accountId, identifier: "welcome" })).created).toBe(true);
  expect(await database.selectFrom("notification_type").select("identifier").orderBy("identifier").execute()).toEqual(
    expect.arrayContaining([{ identifier: "welcome" }]),
  );
});

test("only the account's own; none when the Communication is off; identifiers checked", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const bea = await createTestAccount(database, "bea");
  const made = await createNotification(database, { accountId: ana.accountId, identifier: "contact-added" });
  if (!made.created) throw new Error(made.reason);
  expect(
    await markNotificationRead(database, { accountId: bea.accountId, notificationId: made.notificationId }),
  ).toEqual({
    read: false,
    reason: "none",
  });
  expect(await markNotificationRead(database, { accountId: bea.accountId, notificationId: "junk" })).toEqual({
    read: false,
    reason: "none",
  });
  expect(await deleteNotification(database, { accountId: bea.accountId, notificationId: made.notificationId })).toEqual(
    {
      deleted: false,
      reason: "none",
    },
  );
  expect(await deleteNotification(database, { accountId: bea.accountId, notificationId: "junk" })).toEqual({
    deleted: false,
    reason: "none",
  });
  await disableCommunication(database, { accountId: ana.accountId, identifier: "access-created" });
  expect(await createNotification(database, { accountId: ana.accountId, identifier: "access-created" })).toEqual({
    created: false,
    reason: "disabled",
  });
  expect(await createNotification(database, { accountId: ana.accountId, identifier: "No" })).toEqual({
    created: false,
    reason: "system-identifier-invalid",
  });
});
