import { expect, test } from "vitest";
import { accountLimits, accountTables, DEFAULT_ACCOUNT_LIMITS } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";

const server = { database: {}, limits: { difficulty: 2 } } as unknown as AccountServer;

test("a server's own limits win, the defaults fill the rest", () => {
  expect(accountLimits(server)).toEqual({ ...DEFAULT_ACCOUNT_LIMITS, difficulty: 2 });
  expect(accountLimits({ ...server, limits: undefined } as unknown as AccountServer)).toEqual(DEFAULT_ACCOUNT_LIMITS);
});

test("the account tables are the server's database", () => {
  expect(accountTables(server)).toBe(server.database);
});
