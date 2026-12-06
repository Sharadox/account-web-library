import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { afterEach, beforeEach, expect, test } from "vitest";
import { signInByEmail } from "@sharadox/account-web-library/test-authentication";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => {
  test_ = await createTestServer();
  const owner = await createTestAccount(test_.server.database, "site-owner");
  await setUpAccountApplication(test_.server, { ownerAccountId: owner.accountId });
});
afterEach(() => test_.close());

test("signs an account in by its Email, for tests, and refuses when more is required", async () => {
  await createTestAccount(test_.server.database, "ana");
  const signedIn = await signInByEmail(test_, "ana@example.com");
  expect(signedIn.token).toMatch(/^[\w-]{43}$/);
  await test_.server.database
    .insertInto("required_authentication_method")
    .columns(["authentication_method_id"])
    .expression((expression) => expression.selectFrom("authentication_method").select("id"))
    .execute();
  await test_.server.database.insertInto("contact").defaultValues().execute();
  await expect(signInByEmail(test_, "nobody@example.com", 0)).rejects.toThrow("create-account");
  await expect(signInByEmail(test_, "nope")).rejects.toThrow("address");
  await expect(signInByEmail(test_, "nobody@example.com", 1_000)).rejects.toThrow("too-soon");
  await expect(
    signInByEmail({ server: test_.server, codes: { at: () => ({ code: "abc" }) } as never }, "late@example.com", 0),
  ).rejects.toThrow("incorrect");
});
