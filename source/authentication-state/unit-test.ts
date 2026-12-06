import { expect, test } from "vitest";
import { openAuthentication, sealAuthentication } from "@sharadox/account-web-library/authentication-state";
import type { AuthenticationState } from "@sharadox/account-web-library/authentication-state/type";
import { TEST_SECRET } from "@sharadox/account-web-library/test-server";

const server = { secret: TEST_SECRET } as Parameters<typeof sealAuthentication>[0];
const state: AuthenticationState = {
  purpose: "sign-in",
  nonce: "n",
  identification: { kind: "identifier", value: "ana" },
  accountId: null,
  proven: [],
  sent: {},
};

test("the state of an Authentication travels sealed for 30 minutes", () => {
  const ticket = sealAuthentication(server, state, 0);
  expect(openAuthentication(server, ticket, 1_799_999)).toEqual(state);
  expect(openAuthentication(server, ticket, 1_800_000)).toBeUndefined();
  expect(openAuthentication(server, "x")).toBeUndefined();
  expect(openAuthentication(server, sealAuthentication(server, state))).toEqual(state);
});
