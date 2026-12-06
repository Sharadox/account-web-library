import { requestAuthenticationCode } from "@sharadox/account-web-library/authentication-code-request";
import { completeAuthentication } from "@sharadox/account-web-library/authentication-completion";
import { proveAuthenticationMethod } from "@sharadox/account-web-library/authentication-proof";
import { startAuthentication } from "@sharadox/account-web-library/authentication-start";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

/**
 * For tests: signs an account in by its Email (asks for the code, proves it, completes), when the Email is its only
 * requirement. Throws with the step reached otherwise.
 *
 * @example
 * const { token, accessId } = await signInByEmail(testServer, "ana@example.com");
 */
export async function signInByEmail(
  { server, codes }: Pick<TestServer, "server" | "codes">,
  address: string,
  now = Date.now(),
): Promise<{ token: string; accessId: string; accountId: string }> {
  const started = await startAuthentication(server, {
    identification: { kind: "email", address },
    solution: await createTestSolution(server, now),
    now,
  });
  if (started.status !== "started") throw new Error(started.reason);
  const reference = started.view.methods[0]!.reference;
  const sent = await requestAuthenticationCode(server, {
    ticket: started.view.ticket,
    reference,
    language: "en",
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(server, now),
    now,
  });
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const proven = await proveAuthenticationMethod(server, {
    ticket: sent.view.ticket,
    reference,
    code: codes.at(-1)!.code,
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(server, now),
    now,
  });
  if (proven.status !== "proven") throw new Error(proven.reason);
  const done = await completeAuthentication(server, {
    ticket: proven.view.ticket,
    solution: await createTestSolution(server, now),
    now,
  });
  if (done.status !== "signed-in") throw new Error((done as { reason: string }).reason);
  return { token: done.token, accessId: done.accessId, accountId: done.accountId };
}
