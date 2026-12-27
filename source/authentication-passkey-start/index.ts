import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AuthenticationPasskeyStart } from "@sharadox/account-web-library/authentication-passkey-start/type";
import { authenticationChoices } from "@sharadox/account-web-library/authentication-choice";
import { openAuthentication } from "@sharadox/account-web-library/authentication-state";
import { startPasskeyAuthentication } from "@sharadox/account-web-library/passkey-authentication-start";
import { checkProofOfWork } from "@sharadox/account-web-library/proof-of-work-check";

/**
 * Starts proving one passkey method of an Authentication: the options the browser's passkey ceremony needs, after the
 * page's single-use proof of work (refused `proof`), within the address group's passkey limit
 * (`passkeyAuthenticationsPerAddress`). For a known account's passkey only that passkey may answer; for Sign In With a
 * Passkey (no account yet), any passkey of the relying party. The answer then goes to `proveAuthenticationMethod` as
 * its `response`.
 *
 * @example
 * const started = await startAuthenticationPasskey(server, { ticket, reference, clientAddress, solution });
 * if (started.status === "started") return started.options; // for authenticateWithPasskey
 */
export async function startAuthenticationPasskey(
  server: AccountServer,
  {
    ticket,
    reference,
    clientAddress,
    solution,
    now = Date.now(),
  }: { ticket: string; reference: string; clientAddress: string; solution: Solution; now?: number },
): Promise<AuthenticationPasskeyStart> {
  if (!(await checkProofOfWork(server, { solution, now }))) return { status: "refused", reason: "proof" };
  const state = openAuthentication(server, ticket, now);
  if (!state) return { status: "refused", reason: "ticket" };
  const { choices } = await authenticationChoices(server, state);
  const choice = choices.find((candidate) => candidate.reference === reference);
  const { relyingParty } = server;
  if (!choice || choice.type !== "passkey" || !relyingParty) return { status: "refused", reason: "method" };
  const { subject } = choice;
  let credentialIdentifiers: string[] = [];
  if (subject.type === "method") {
    const passkey = await server.database
      .selectFrom("passkey")
      .innerJoin(
        "device_authentication_method",
        "device_authentication_method.id",
        "passkey.device_authentication_method_id",
      )
      .select("passkey.credential_identifier")
      .where("device_authentication_method.authentication_method_id", "=", subject.method.id)
      .executeTakeFirstOrThrow();
    credentialIdentifiers = [passkey.credential_identifier];
  }
  const started = await startPasskeyAuthentication(server, { relyingParty, clientAddress, credentialIdentifiers, now });
  if (!started.started)
    return { status: "refused", reason: "rate-limit", retryAfterSeconds: started.retryAfterSeconds };
  return { status: "started", options: started.options };
}
