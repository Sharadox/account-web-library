import { afterEach, beforeEach, expect, test } from "vitest";
import { proveAuthenticationMethod } from "@sharadox/account-web-library/authentication-prove";
import { startAuthentication } from "@sharadox/account-web-library/authentication-start";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";
import { startAuthenticationPasskey } from "@sharadox/account-web-library/authentication-passkey-start";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const start = async (identification: Parameters<typeof startAuthentication>[1]["identification"]) => {
  const result = await startAuthentication(test_.server, {
    identification,
    solution: await createTestSolution(test_.server, 0),
    now: 0,
  });
  if (result.status !== "started") throw new Error(result.reason);
  return result.view;
};
const passkeyStart = async (now = 1_000) => {
  const result = await startAuthentication(test_.server, {
    identification: { type: "passkey" },
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });
  if (result.status !== "started") throw new Error(result.reason);
  return result.view;
};
const proveWith = async (ticket: string, reference: string, response: unknown, now = 1_000) =>
  proveAuthenticationMethod(test_.server, {
    ticket,
    reference,
    response,
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });

test("an identified account's passkey is listed, its options name it, and only it proves it", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const bea = await createTestAccount(test_.server.database, "bea");
  const own = await registerTestPasskey(test_.server, ana.accountId);
  const other = await registerTestPasskey(test_.server, ana.accountId);
  const beas = await registerTestPasskey(test_.server, bea.accountId);
  const view = await start({ type: "identifier", value: "ana" });
  expect(view.methods.map(({ type }) => type)).toEqual(["email", "passkey", "passkey"]);
  const reference = view.methods[1]!.reference;
  const options = async (ticket: string, chosen: string, now = 1_000) =>
    startAuthenticationPasskey(test_.server, {
      ticket,
      reference: chosen,
      clientAddress: "203.0.113.7",
      solution: await createTestSolution(test_.server, now),
      now,
    });
  const started = await options(view.ticket, reference);
  if (started.status !== "started") throw new Error(started.reason);
  expect(started.options.allowCredentials).toEqual([
    expect.objectContaining({ id: own.passkey.credentialIdentifier, type: "public-key" }),
  ]);
  expect(await proveWith(view.ticket, reference, beas.passkey.authenticate(started.options.challenge))).toEqual({
    status: "refused",
    reason: "incorrect",
  });
  const again = await options(view.ticket, reference);
  if (again.status !== "started") throw new Error(again.reason);
  expect(await proveWith(view.ticket, reference, other.passkey.authenticate(again.options.challenge))).toEqual({
    status: "refused",
    reason: "incorrect",
  });
  const third = await options(view.ticket, reference);
  if (third.status !== "started") throw new Error(third.reason);
  const proven = await proveWith(view.ticket, reference, own.passkey.authenticate(third.options.challenge));
  expect(proven).toMatchObject({ status: "proven", accountId: ana.accountId, view: { step: "complete" } });
});

test("a passkey's options are refused for a bad ticket, a method that isn't a passkey, no relying party, no proof of work and past the limit", async () => {
  await createTestAccount(test_.server.database, "ana");
  const view = await start({ type: "identifier", value: "ana" });
  const email = view.methods[0]!.reference;
  const discoverable = await passkeyStart();
  const ask = async (server: typeof test_.server, ticket: string, reference: string, solution?: unknown) =>
    startAuthenticationPasskey(server, {
      ticket,
      reference,
      clientAddress: "203.0.113.9",
      solution: (solution ?? (await createTestSolution(test_.server, 1_000))) as never,
      now: 1_000,
    });
  expect(await ask(test_.server, "x", email)).toEqual({ status: "refused", reason: "ticket" });
  expect(await ask(test_.server, view.ticket, email)).toEqual({ status: "refused", reason: "method" });
  expect(
    await ask({ ...test_.server, relyingParty: undefined }, discoverable.ticket, discoverable.methods[0]!.reference),
  ).toEqual({ status: "refused", reason: "method" });
  expect(await ask(test_.server, discoverable.ticket, discoverable.methods[0]!.reference, {})).toEqual({
    status: "refused",
    reason: "proof",
  });
  const started = await ask(test_.server, discoverable.ticket, discoverable.methods[0]!.reference);
  expect(started).toMatchObject({ status: "started", options: { allowCredentials: [] } });
  const limited = {
    ...test_.server,
    limits: { difficulty: 1, passkeyAuthenticationsPerAddress: { capacity: 1, refillPerSecond: 1 / 60 } },
  };
  await ask(limited, discoverable.ticket, discoverable.methods[0]!.reference);
  expect(await ask(limited, discoverable.ticket, discoverable.methods[0]!.reference)).toMatchObject({
    status: "refused",
    reason: "rate-limit",
  });
});
