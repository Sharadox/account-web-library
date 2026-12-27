import { expect, test } from "vitest";
import { accountLimits, accountTables, DEFAULT_ACCOUNT_LIMITS } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";

const server = { database: {}, limits: { difficulty: 2 } } as unknown as AccountServer;

test("a server's own limits win, the defaults fill the rest", () => {
  expect(accountLimits(server)).toEqual({ ...DEFAULT_ACCOUNT_LIMITS, difficulty: 2 });
  expect(accountLimits({ ...server, limits: undefined } as unknown as AccountServer)).toEqual(DEFAULT_ACCOUNT_LIMITS);
});

test("passkey sign-ins and public-key reads have their limits among the others", () => {
  expect(DEFAULT_ACCOUNT_LIMITS.passkeyAuthenticationsPerAddress).toEqual({ capacity: 30, refillPerSecond: 1 / 6 });
  expect(DEFAULT_ACCOUNT_LIMITS.publicKeyReadsPerAccount).toEqual({ capacity: 60, refillPerSecond: 1 });
});

test("the account tables are the server's database", () => {
  expect(accountTables(server)).toBe(server.database);
});

test("Communications sent by Applications have their limits per Application and per account", () => {
  expect(DEFAULT_ACCOUNT_LIMITS.communicationsPerApplication).toEqual({ capacity: 1000, refillPerSecond: 10 });
  expect(DEFAULT_ACCOUNT_LIMITS.communicationsPerAccount).toEqual({ capacity: 20, refillPerSecond: 1 / 180 });
});
