import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import { randomBytes } from "node:crypto";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { authenticationView } from "@sharadox/account-web-library/authentication-choice";
import type {
  ActionAuthenticationStart,
  AuthenticationStart,
} from "@sharadox/account-web-library/authentication-start/type";
import type { AuthenticationState } from "@sharadox/account-web-library/authentication-state/type";
import { normalizeEmail } from "@sharadox/account-web-library/email-address";
import { checkIdentifier } from "@sharadox/account-web-library/identifier";
import { identifierValueIndex } from "@sharadox/account-web-library/identifier-value-field";
import { checkProofOfWork } from "@sharadox/account-web-library/proof-of-work-check";

const nonce = () => randomBytes(16).toString("base64url");

/**
 * Starts Sign In (which is also Create Account: the same page, never telling whether an account exists), from the
 * way the person picked to identify the account, after the page's single-use proof of work (refused `proof` when it is
 * missing, invalid or reused, for known and unknown Identifiers alike). Nothing is sent: codes go only when asked
 * (`requestAuthenticationCode`). See `authenticationChoices` for what is offered.
 *
 * @example
 * const result = await startAuthentication(server, { identification: { type: "email", address }, solution });
 */
export async function startAuthentication(
  server: AccountServer,
  {
    identification,
    solution,
    now = Date.now(),
  }: {
    identification: { type: "identifier"; value: string } | { type: "email"; address: string };
    /** The page's solved proof of work. */
    solution: Solution;
    now?: number;
  },
): Promise<AuthenticationStart> {
  if (!(await checkProofOfWork(server, { solution, now }))) return { status: "refused", reason: "proof" };
  const base = { purpose: "sign-in" as const, nonce: nonce(), proven: [], sent: {} };
  if (identification.type === "email") {
    let address: string;
    try {
      address = normalizeEmail(identification.address);
    } catch {
      return { status: "refused", reason: "address" };
    }
    const state: AuthenticationState = { ...base, identification: { type: "email", address }, accountId: null };
    return { status: "started", view: await authenticationView(server, state, now) };
  }
  const check = checkIdentifier(identification.value);
  if (!check.valid) return { status: "refused", reason: "identifier" };
  const owner = await server.database
    .selectFrom("identifier")
    .innerJoin("account_identifier", "account_identifier.identifier_id", "identifier.id")
    .select("account_identifier.account_id")
    .where("identifier.value_index", "=", await identifierValueIndex(server.keyring, check.key))
    .executeTakeFirst();
  const state: AuthenticationState = {
    ...base,
    identification: { type: "identifier", value: identification.value },
    accountId: owner?.account_id ?? null,
  };
  return { status: "started", view: await authenticationView(server, state, now) };
}

/**
 * Starts the Authentication an Action asks for when already signed in: the Required methods to prove, or, with none
 * Required, every method to pick one from, after the page's single-use proof of work (refused `proof` otherwise). Once
 * complete, the Access counts as authenticated for 10 minutes.
 *
 * @example
 * const result = await startActionAuthentication(server, { access, solution });
 * if (result.status === "started") return result.view;
 */
export async function startActionAuthentication(
  server: AccountServer,
  { access, solution, now = Date.now() }: { access: Access; solution: Solution; now?: number },
): Promise<ActionAuthenticationStart> {
  if (!(await checkProofOfWork(server, { solution, now }))) return { status: "refused", reason: "proof" };
  const view = await authenticationView(
    server,
    {
      purpose: "action",
      nonce: nonce(),
      identification: { type: "access" },
      accountId: access.accountId,
      accessId: access.id,
      proven: [],
      sent: {},
    },
    now,
  );
  return { status: "started", view };
}
