// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { EncryptionPanel } from "@sharadox/account-web-library/encryption-panel";
import type {
  EncryptionFunctions,
  EncryptionPanelProperties,
  EncryptionScreenState,
} from "@sharadox/account-web-library/encryption-panel/type";

const passkeyBrowser = vi.hoisted(() => ({ authenticateWithPasskey: vi.fn() }));
vi.mock("@sharadox/account-web-library/passkey-browser", () => passkeyBrowser);

afterEach(cleanup);
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => passkeyBrowser.authenticateWithPasskey.mockReset());

const PHRASE = Array.from({ length: 24 }, (_, index) => `word${index + 1}`).join(" ");
const ACCOUNT_KEY = new Uint8Array(32).fill(1);
const PRF = new Uint8Array(32).fill(2);

const notSetUp: EncryptionScreenState = {
  accountId: "a1",
  setUp: false,
  generation: null,
  recoveryPhraseMadeAt: null,
  passkeys: [
    {
      passkeyId: "p1",
      authenticationMethodId: "m1",
      createdAt: "2026-07-01T12:05:00.000Z",
      prf: true,
      opensData: false,
    },
    {
      passkeyId: "p2",
      authenticationMethodId: "m2",
      createdAt: "2026-07-02T12:05:00.000Z",
      prf: false,
      opensData: false,
    },
  ],
};
const setUp: EncryptionScreenState = {
  ...notSetUp,
  setUp: true,
  generation: 1,
  recoveryPhraseMadeAt: "2026-07-03T12:05:00.000Z",
  passkeys: [
    { ...notSetUp.passkeys[0]!, opensData: true },
    notSetUp.passkeys[1]!,
    { ...notSetUp.passkeys[0]!, passkeyId: "p3", authenticationMethodId: "m3" },
  ],
};
const key = {
  accountKeyId: "k1",
  generation: 1,
  encryptionPublicKey: "e",
  signingPublicKey: "s",
  privateKeyCiphertext: "c",
  recoveryWrappedKey: "recovery-wrap",
  passkeyWraps: [{ passkeyId: "p1", salt: "salt", wrappedKey: "passkey-wrap" }],
};

const fakes = (): EncryptionFunctions => ({
  createAccount: vi.fn(async ({ accountId }) => ({
    account: { accountId, generation: 1, accountKey: ACCOUNT_KEY },
    record: { generation: 1, encryptionPublicKey: "e", signingPublicKey: "s", privateKeyCiphertext: "c" },
  })),
  createRecoveryPhrase: vi.fn(() => PHRASE),
  wrapAccountKeyWithRecoveryPhrase: vi.fn(async () => "recovery-wrap"),
  wrapAccountKeyWithPasskey: vi.fn(async () => ({ salt: "salt", wrappedKey: "passkey-wrap" })),
  unwrapAccountKeyWithPasskey: vi.fn(async () => ACCOUNT_KEY),
  unwrapAccountKeyWithRecoveryPhrase: vi.fn(async ({ phrase }) => {
    if (phrase !== PHRASE) throw new Error("DecryptionError");
    return ACCOUNT_KEY;
  }),
});

const panel = (properties: Partial<EncryptionPanelProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <EncryptionPanel
      locale="en"
      applicationName="Sharadox"
      state={Promise.resolve(setUp)}
      encryption={fakes()}
      readAccountKey={vi.fn(async () => key)}
      createAccountKey={vi.fn(async () => null)}
      setAccountKeyRecovery={vi.fn(async () => null)}
      addAccountKeyPasskeyWrap={vi.fn(async () => null)}
      startPasskeyUnlock={vi.fn(async () => ({ options: { challenge: "c" } }))}
      verifyPasskeyUnlock={vi.fn(async () => ({ passkeyId: "p1" }))}
      {...properties}
    />
  </ToastProvider>
);

/** Goes through the recovery phrase's dialog: the box, the words, three typed back, Save. */
const confirmPhrase = async () => {
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("checkbox"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Show the Words" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "I Kept Them" }));
  const positions = within(dialog)
    .getAllByText(/^Word \d+$/)
    .map((label) => Number(label.textContent!.slice(5)));
  within(dialog)
    .getAllByRole("textbox")
    .forEach((field, index) => fireEvent.change(field, { target: { value: `word${positions[index]}` } }));
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Save" })));
};

/** Saves again from the dialog's last step, after a refusal kept it open. */
const saveAgain = () =>
  act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" })));

const text = () => document.body.textContent ?? "";

test("while the state is on its way: both sections with skeletons, nothing to press", () => {
  render(panel({ state: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { name: "Your Keys" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Passkeys That Open Your Data" })).toBeTruthy();
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: "Set Up Encryption" })).toBeNull();
});

test("by default the keys are made in the browser by end-to-end-encryption-web-library itself", async () => {
  const createAccountKey = vi.fn().mockResolvedValue(null);
  await act(async () => render(panel({ state: Promise.resolve(notSetUp), encryption: undefined, createAccountKey })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Set Up Encryption" })));
  const dialog = screen.getByRole("dialog");
  // A real 24-word BIP39 phrase.
  expect(within(dialog).queryAllByRole("listitem")).toHaveLength(0);
  await act(async () => fireEvent.click(within(dialog).getByRole("checkbox")));
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Show the Words" })));
  expect(within(dialog).getAllByRole("listitem")).toHaveLength(24);
});

test("Set Up Encryption: the phrase's dialog first, then the keys are made, wrapped and saved; it then shows unlocked", async () => {
  const encryption = fakes();
  const createAccountKey = vi.fn().mockResolvedValueOnce({ reason: "who-knows" }).mockResolvedValue(null);
  const onUnlock = vi.fn();
  await act(async () => render(panel({ state: Promise.resolve(notSetUp), encryption, createAccountKey, onUnlock })));
  expect(text()).toContain("Not Set Up");
  expect(screen.getByText("No passkey can open your data until encryption is set up.")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Set Up Encryption" })));
  expect(screen.getByRole("dialog").textContent).toContain("Sharadox can't recover it, and nobody else can.");
  await confirmPhrase();
  expect(encryption.createAccount).toHaveBeenCalledWith({ accountId: "a1" });
  expect(encryption.wrapAccountKeyWithRecoveryPhrase).toHaveBeenCalledWith({
    accountKey: ACCOUNT_KEY,
    phrase: PHRASE,
    accountId: "a1",
  });
  expect(createAccountKey).toHaveBeenCalledWith({
    encryptionPublicKey: "e",
    signingPublicKey: "s",
    privateKeyCiphertext: "c",
    recoveryWrappedKey: "recovery-wrap",
  });
  expect(text()).toContain("Something went wrong. Please try again.");
  expect(text()).toContain("Not Set Up");
  await saveAgain();
  expect(text()).toContain("Encryption set up.");
  expect(text()).toContain("Unlocked");
  expect(onUnlock).toHaveBeenCalledWith({ accountId: "a1", generation: 1, accountKey: ACCOUNT_KEY });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a failure inside the browser's encryption is said, and nothing is saved", async () => {
  const encryption = { ...fakes(), createAccount: vi.fn(async () => Promise.reject(new Error("no crypto"))) };
  const createAccountKey = vi.fn();
  await act(async () => render(panel({ state: Promise.resolve(notSetUp), encryption, createAccountKey })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Set Up Encryption" })));
  await confirmPhrase();
  expect(createAccountKey).not.toHaveBeenCalled();
  expect(text()).toContain("Something went wrong. Please try again.");
});

test("Unlock With a Passkey: the device's PRF output opens its wrap; then Lock This Device", async () => {
  passkeyBrowser.authenticateWithPasskey.mockResolvedValue({ response: { id: "r" }, prfOutput: PRF });
  const encryption = fakes();
  const verifyPasskeyUnlock = vi.fn(async () => ({ passkeyId: "p1" }));
  const onUnlock = vi.fn();
  const onLock = vi.fn();
  await act(async () => render(panel({ encryption, verifyPasskeyUnlock, onUnlock, onLock })));
  expect(text()).toContain("Locked");
  expect(text()).toContain("Opens Your Data");
  expect(text()).toContain("Can't Open Data");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  expect(passkeyBrowser.authenticateWithPasskey).toHaveBeenCalledWith({ challenge: "c" });
  expect(verifyPasskeyUnlock).toHaveBeenCalledWith({ id: "r" });
  expect(encryption.unwrapAccountKeyWithPasskey).toHaveBeenCalledWith({
    salt: "salt",
    wrappedKey: "passkey-wrap",
    passkeyId: "p1",
    prfOutput: PRF,
    accountId: "a1",
  });
  expect(text()).toContain("Unlocked.");
  expect(onUnlock).toHaveBeenCalledWith({ accountId: "a1", generation: 1, accountKey: ACCOUNT_KEY });
  fireEvent.click(screen.getByRole("button", { name: "Lock This Device" }));
  expect(text()).toContain("This device is locked.");
  expect(onLock).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Unlock With a Passkey" })).toBeTruthy();
});

test("Unlock With a Passkey refused at every step says why", async () => {
  const encryption = fakes();
  const startPasskeyUnlock = vi
    .fn()
    .mockResolvedValueOnce({ reason: "passkey" })
    .mockResolvedValue({ options: { challenge: "c" } });
  const verifyPasskeyUnlock = vi
    .fn()
    .mockResolvedValueOnce({ reason: "incorrect" })
    .mockResolvedValueOnce({ passkeyId: "p1" })
    .mockResolvedValueOnce({ passkeyId: "p2" })
    .mockResolvedValue({ passkeyId: "p1" });
  const readAccountKey = vi.fn().mockResolvedValueOnce({ reason: "who-knows" }).mockResolvedValue(key);
  encryption.unwrapAccountKeyWithPasskey = vi.fn().mockRejectedValueOnce(new Error("DecryptionError"));
  passkeyBrowser.authenticateWithPasskey
    .mockRejectedValueOnce(new Error("NotAllowedError"))
    .mockResolvedValueOnce({ response: {}, prfOutput: null })
    .mockResolvedValue({ response: {}, prfOutput: PRF });
  await act(async () => render(panel({ encryption, startPasskeyUnlock, verifyPasskeyUnlock, readAccountKey })));
  const unlock = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  await unlock();
  expect(text()).toContain("Passkeys can't be used here.");
  await unlock();
  expect(text()).toContain("Your passkey didn't answer.");
  await unlock();
  expect(text()).toContain("That passkey can't open your data.");
  await unlock();
  expect(text()).toContain("That code isn't right.");
  await unlock();
  expect(readAccountKey).toHaveBeenCalledTimes(1);
  expect(text()).toContain("Something went wrong. Please try again.");
  // A passkey without a wrap of the current key can't open it.
  await unlock();
  expect(readAccountKey).toHaveBeenCalledTimes(2);
  expect(encryption.unwrapAccountKeyWithPasskey).not.toHaveBeenCalled();
  await unlock();
  expect(encryption.unwrapAccountKeyWithPasskey).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Lock This Device" })).toBeNull();
});

test("Use Your Recovery Phrase: the typed words open the data; wrong ones say so", async () => {
  const readAccountKey = vi.fn().mockResolvedValueOnce({ reason: "who-knows" }).mockResolvedValue(key);
  await act(async () => render(panel({ readAccountKey })));
  fireEvent.click(screen.getByRole("button", { name: "Use Your Recovery Phrase" }));
  const dialog = screen.getByRole("dialog");
  const field = within(dialog).getByRole("textbox", { name: "Recovery Phrase" });
  const unlock = within(dialog).getByRole("button", { name: "Unlock" });
  fireEvent.change(field, { target: { value: PHRASE } });
  await act(async () => fireEvent.click(unlock));
  expect(within(dialog).getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
  fireEvent.change(field, { target: { value: "wrong words" } });
  await act(async () => fireEvent.click(unlock));
  expect(within(dialog).getByRole("alert").textContent).toBe("That recovery phrase doesn't open your data.");
  fireEvent.change(field, { target: { value: PHRASE } });
  await act(async () => fireEvent.click(unlock));
  expect(text()).toContain("Unlocked.");
  fireEvent.click(screen.getByRole("button", { name: "Lock This Device" }));
  fireEvent.click(screen.getByRole("button", { name: "Use Your Recovery Phrase" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
  expect(screen.getByRole("button", { name: "Unlock With a Passkey" })).toBeTruthy();
});

test("unlocked: Make a New Recovery Phrase, and Let It Open Your Data for a passkey that could (back if refused)", async () => {
  passkeyBrowser.authenticateWithPasskey.mockResolvedValue({ response: {}, prfOutput: PRF });
  const encryption = fakes();
  const setAccountKeyRecovery = vi.fn().mockResolvedValueOnce({ reason: "who-knows" }).mockResolvedValue(null);
  const addAccountKeyPasskeyWrap = vi.fn().mockResolvedValueOnce({ reason: "who-knows" }).mockResolvedValue(null);
  const startPasskeyUnlock = vi.fn(async () => ({ options: { challenge: "c" } }));
  const verifyPasskeyUnlock = vi
    .fn()
    .mockResolvedValueOnce({ passkeyId: "p1" })
    .mockResolvedValueOnce({ passkeyId: "p1" })
    .mockResolvedValue({ passkeyId: "p3" });
  await act(async () =>
    render(
      panel({ encryption, setAccountKeyRecovery, addAccountKeyPasskeyWrap, startPasskeyUnlock, verifyPasskeyUnlock }),
    ),
  );
  expect(screen.queryByRole("button", { name: "Let It Open Your Data" })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Make a New Recovery Phrase" })));
  await confirmPhrase();
  expect(setAccountKeyRecovery).toHaveBeenCalledWith("recovery-wrap");
  await saveAgain();
  expect(text()).toContain("New recovery phrase saved. The old one no longer works.");
  const let_ = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Let It Open Your Data" })));
  // The wrong passkey answered: nothing is wrapped.
  await let_();
  expect(startPasskeyUnlock).toHaveBeenLastCalledWith({ passkeyId: "p3" });
  expect(text()).toContain("That passkey can't open your data.");
  await let_();
  expect(encryption.wrapAccountKeyWithPasskey).toHaveBeenCalledWith({
    accountKey: ACCOUNT_KEY,
    prfOutput: PRF,
    accountId: "a1",
    passkeyId: "p3",
  });
  expect(addAccountKeyPasskeyWrap).toHaveBeenCalledWith({ passkeyId: "p3", salt: "salt", wrappedKey: "passkey-wrap" });
  expect(screen.getByRole("button", { name: "Let It Open Your Data" })).toBeTruthy();
  await let_();
  expect(text()).toContain("That passkey now opens your data.");
  expect(screen.queryByRole("button", { name: "Let It Open Your Data" })).toBeNull();
});

test("no passkey yet: says where to add one", async () => {
  await act(async () => render(panel({ state: Promise.resolve({ ...setUp, passkeys: [] }) })));
  expect(screen.getByText("No passkey yet. Add one in Authentication.")).toBeTruthy();
});

test("a failure inside the browser's encryption while letting a passkey open the data is said", async () => {
  passkeyBrowser.authenticateWithPasskey.mockResolvedValue({ response: {}, prfOutput: PRF });
  const encryption = { ...fakes(), wrapAccountKeyWithPasskey: vi.fn(async () => Promise.reject(new Error("no"))) };
  const verifyPasskeyUnlock = vi
    .fn()
    .mockResolvedValueOnce({ passkeyId: "p1" })
    .mockResolvedValueOnce({ reason: "incorrect" })
    .mockResolvedValue({ passkeyId: "p3" });
  const addAccountKeyPasskeyWrap = vi.fn();
  await act(async () => render(panel({ encryption, verifyPasskeyUnlock, addAccountKeyPasskeyWrap })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  const let_ = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Let It Open Your Data" })));
  await let_();
  expect(text()).toContain("That code isn't right.");
  await let_();
  expect(text()).toContain("Something went wrong. Please try again.");
  expect(addAccountKeyPasskeyWrap).not.toHaveBeenCalled();
});
