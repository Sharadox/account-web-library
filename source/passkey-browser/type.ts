/**
 * What a passkey ceremony gives in the browser: the answer to send to the server (with no PRF output in it), and the
 * PRF output (32 bytes) when the authenticator gave one, which opens the account key and never leaves the browser.
 */
export interface PasskeyBrowserResult<Response> {
  response: Response;
  prfOutput: Uint8Array | null;
}
