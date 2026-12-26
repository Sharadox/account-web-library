/**
 * What a passkey assertion proves: the account, its Authentication Method and passkey, and whether the passkey gives
 * PRF (so the browser may open the account key with it); or nothing, whatever went wrong, so a refusal tells nobody
 * whether a credential or an account exists.
 */
export type PasskeyAuthentication =
  | { verified: true; accountId: string; authenticationMethodId: string; passkeyId: string; prf: boolean }
  | { verified: false };
