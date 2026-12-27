import { afterEach, beforeEach, expect, test } from "vitest";
import { requestAuthenticationCode } from "@sharadox/account-web-library/authentication-code-request";
import { startAuthentication } from "@sharadox/account-web-library/authentication-start";
import { decodeBase32 } from "@sharadox/account-web-library/base-32";
import {
  confirmAuthenticatorApplication,
  startAuthenticatorApplication,
} from "@sharadox/account-web-library/authenticator-application-set-up";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";
import { totpCode } from "@sharadox/account-web-library/totp";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const ask = async (ticket: string, reference: string, now: number) =>
  requestAuthenticationCode(test_.server, {
    ticket,
    reference,
    language: "en",
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });

const started = async (identification: Parameters<typeof startAuthentication>[1]["identification"], now = 0) => {
  const result = await startAuthentication(test_.server, {
    identification,
    solution: await createTestSolution(test_.server, now),
    now,
  });
  if (result.status !== "started") throw new Error(result.reason);
  return result.view;
};

test("sends a code only when asked, with the countdowns, to a known or unknown Email alike", async () => {
  await createTestAccount(test_.server.database, "ana");
  for (const address of ["ana@example.com", "zed@example.com"]) {
    const view = await started({ type: "email", address });
    const sent = await ask(view.ticket, view.methods[0]!.reference, 0);
    if (sent.status !== "sent") throw new Error(sent.reason);
    expect(sent).toMatchObject({ expiresAt: new Date(600_000), resendAt: new Date(60_000) });
    expect(sent.view.methods[0]).toMatchObject({
      sentAt: new Date(0),
      expiresAt: new Date(600_000),
      resendAt: new Date(60_000),
    });
    await sent.deliver();
  }
  expect(test_.codes.map(({ address }) => address)).toEqual(["ana@example.com", "zed@example.com"]);
});

test("an unknown Identifier's method answers like a real one, and sends nothing", async () => {
  await createTestAccount(test_.server.database, "ana");
  const real = await started({ type: "identifier", value: "ana" });
  const decoy = await started({ type: "identifier", value: "nobody" });
  const realSent = await ask(real.ticket, real.methods[0]!.reference, 0);
  const decoySent = await ask(decoy.ticket, decoy.methods[0]!.reference, 0);
  if (realSent.status !== "sent" || decoySent.status !== "sent") throw new Error("refused");
  expect(Object.keys(decoySent).sort()).toEqual(Object.keys(realSent).sort());
  expect(decoySent.view.methods[0]).toMatchObject({ sentAt: new Date(0) });
  await realSent.deliver();
  await decoySent.deliver();
  expect(test_.codes).toHaveLength(1);
  expect(await ask(decoySent.view.ticket, decoy.methods[0]!.reference, 10_000)).toMatchObject({
    status: "refused",
    reason: "too-soon",
  });
});

test("refuses a bad ticket, an unknown reference, an Authenticator Application, and refusals of sending", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const setup = await startAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    issuer: "Example",
    now: 0,
  });
  await confirmAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    ticket: setup.ticket,
    code: totpCode(decodeBase32(setup.secret), 0),
    now: 0,
  });
  const view = await started({ type: "identifier", value: "ana" });
  expect(await ask("x", "y", 0)).toEqual({ status: "refused", reason: "ticket" });
  expect(await ask(view.ticket, "unknown", 0)).toEqual({ status: "refused", reason: "method" });
  const device = view.methods.find(({ type }) => type === "authenticator-application")!;
  expect(await ask(view.ticket, device.reference, 0)).toEqual({ status: "refused", reason: "method" });
  const email = view.methods.find(({ type }) => type === "email")!;
  expect((await ask(view.ticket, email.reference, 0)).status).toBe("sent");
  expect(await ask(view.ticket, email.reference, 1_000)).toMatchObject({ status: "refused", reason: "too-soon" });
});

test("a passkey sends no code: Sign In With a Passkey's method, and a listed passkey", async () => {
  const view = await started({ type: "passkey" });
  expect(await ask(view.ticket, view.methods[0]!.reference, 0)).toEqual({ status: "refused", reason: "method" });
  const ana = await createTestAccount(test_.server.database, "ana");
  await registerTestPasskey(test_.server, ana.accountId);
  const listed = await started({ type: "identifier", value: "ana" });
  const passkey = listed.methods.find(({ type }) => type === "passkey")!;
  expect(await ask(listed.ticket, passkey.reference, 0)).toEqual({ status: "refused", reason: "method" });
});
