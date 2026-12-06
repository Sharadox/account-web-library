import { randomBytes } from "node:crypto";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { authenticationView } from "@sharadox/account-web-library/authentication-choice";
import type { AuthenticationView } from "@sharadox/account-web-library/authentication-choice/type";
import type { AuthenticationStart } from "@sharadox/account-web-library/authentication-start/type";
import type { AuthenticationState } from "@sharadox/account-web-library/authentication-state/type";
import { normalizeEmail } from "@sharadox/account-web-library/email-address";
import { checkIdentifier } from "@sharadox/account-web-library/identifier";

const nonce = () => randomBytes(16).toString("base64url");

/**
 * Starts Sign In (which is also Create Account: the same page, never telling whether an account exists), from the
 * way the person picked to identify the account. Nothing is sent: codes go only when asked
 * (`requestAuthenticationCode`). See `authenticationChoices` for what is offered.
 *
 * @example
 * const result = await startAuthentication(server, { identification: { kind: "email", address } });
 */
export async function startAuthentication(
  server: AccountServer,
  {
    identification,
    now = Date.now(),
  }: { identification: { kind: "identifier"; value: string } | { kind: "email"; address: string }; now?: number },
): Promise<AuthenticationStart> {
  const base = { purpose: "sign-in" as const, nonce: nonce(), proven: [], sent: {} };
  if (identification.kind === "email") {
    let address: string;
    try {
      address = normalizeEmail(identification.address);
    } catch {
      return { status: "refused", reason: "address" };
    }
    const state: AuthenticationState = { ...base, identification: { kind: "email", address }, accountId: null };
    return { status: "started", view: await authenticationView(server, state, now) };
  }
  const check = checkIdentifier(identification.value);
  if (!check.valid) return { status: "refused", reason: "identifier" };
  const owner = await server.database
    .selectFrom("identifier")
    .innerJoin("account_identifier", "account_identifier.identifier_id", "identifier.id")
    .select("account_identifier.account_id")
    .where((expression) => expression(expression.fn("lower", ["identifier.value"]), "=", check.key))
    .executeTakeFirst();
  const state: AuthenticationState = {
    ...base,
    identification: { kind: "identifier", value: identification.value },
    accountId: owner?.account_id ?? null,
  };
  return { status: "started", view: await authenticationView(server, state, now) };
}

/**
 * Starts the Authentication an Action asks for when already signed in: the Required methods to prove, or, with none
 * Required, every method to pick one from. Once complete, the Access counts as authenticated for 10 minutes.
 *
 * @example
 * const view = await startActionAuthentication(server, { access });
 */
export function startActionAuthentication(
  server: AccountServer,
  { access, now = Date.now() }: { access: Access; now?: number },
): Promise<AuthenticationView> {
  return authenticationView(
    server,
    {
      purpose: "action",
      nonce: nonce(),
      identification: { kind: "access" },
      accountId: access.accountId,
      accessId: access.id,
      proven: [],
      sent: {},
    },
    now,
  );
}
