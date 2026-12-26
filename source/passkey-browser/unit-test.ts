// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from "vitest";

const startRegistration = vi.fn();
const startAuthentication = vi.fn();
vi.mock("@simplewebauthn/browser", () => ({
  startRegistration: (options: unknown) => startRegistration(options),
  startAuthentication: (options: unknown) => startAuthentication(options),
}));

const { PASSKEY_PRF_INPUT, authenticateWithPasskey, registerPasskey } =
  await import("@sharadox/account-web-library/passkey-browser");

const output = new Uint8Array(32).fill(9);
const answer = (prf: unknown) => ({
  id: "credential",
  rawId: "credential",
  type: "public-key",
  response: {},
  clientExtensionResults: { credProps: { rk: true }, ...(prf === undefined ? {} : { prf }) },
});

beforeEach(() => {
  startRegistration.mockReset();
  startAuthentication.mockReset();
});

test("the PRF input is SHA-256 of sharadox-account-key-v1, as end-to-end-encryption-web-library's", async () => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("sharadox-account-key-v1"));
  expect([...PASSKEY_PRF_INPUT]).toEqual([...new Uint8Array(digest)]);
});

test("registers asking the authenticator for PRF with the fixed input, keeping the output in the browser", async () => {
  startRegistration.mockResolvedValue(answer({ enabled: true, results: { first: output.buffer } }));
  const result = await registerPasskey({ challenge: "c", extensions: { prf: {} } } as never);
  expect(result.prfOutput).toEqual(output);
  expect(result.response.clientExtensionResults).toEqual({ credProps: { rk: true }, prf: { enabled: true } });
  const [{ optionsJSON, overrideCreateOptions }] = startRegistration.mock.calls[0]!;
  expect(optionsJSON).toEqual({ challenge: "c", extensions: { prf: {} } });
  const changed = overrideCreateOptions({
    publicKey: { challenge: new Uint8Array(1), extensions: { credProps: true } },
  });
  expect(changed.publicKey.extensions).toEqual({ credProps: true, prf: { eval: { first: PASSKEY_PRF_INPUT } } });
  expect(overrideCreateOptions({})).toEqual({
    publicKey: { extensions: { prf: { eval: { first: PASSKEY_PRF_INPUT } } } },
  });
});

test("an authenticator without PRF gives no output, and says so", async () => {
  startRegistration.mockResolvedValue(answer({ enabled: false }));
  expect(await registerPasskey({} as never)).toEqual({
    response: answer({ enabled: false }),
    prfOutput: null,
  });
  startRegistration.mockResolvedValue(answer(undefined));
  expect(await registerPasskey({} as never)).toEqual({ response: answer(undefined), prfOutput: null });
});

test("signs in with PRF evaluated, the output as bytes whatever view the browser gives", async () => {
  startAuthentication.mockResolvedValue(answer({ results: { first: new DataView(output.buffer, 0, 32) } }));
  const result = await authenticateWithPasskey({ challenge: "c" } as never);
  expect(result.prfOutput).toEqual(output);
  expect(result.response.clientExtensionResults).toEqual({ credProps: { rk: true } });
  const [{ overrideGetOptions, useBrowserAutofill }] = startAuthentication.mock.calls[0]!;
  expect(useBrowserAutofill).toBe(false);
  expect(overrideGetOptions({ publicKey: { challenge: new Uint8Array(1) } }).publicKey.extensions).toEqual({
    prf: { eval: { first: PASSKEY_PRF_INPUT } },
  });
  startAuthentication.mockResolvedValue(answer({}));
  await expect(authenticateWithPasskey({} as never, { browserAutofill: true })).resolves.toEqual({
    response: answer(undefined),
    prfOutput: null,
  });
  expect(startAuthentication.mock.calls[1]![0].useBrowserAutofill).toBe(true);
});
