// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { EncryptionUnlock } from "@sharadox/account-web-library/encryption-unlock";

const unlock = vi.hoisted(() => {
  class AccountKeyUnlockError extends Error {
    readonly reason: string;
    constructor(reason: string) {
      super(reason);
      this.reason = reason;
    }
  }
  return { AccountKeyUnlockError, unlockAccountKey: vi.fn(), lockAccountKey: vi.fn() };
});
vi.mock("@sharadox/account-web-library/account-key-unlock", () => unlock);

const ORIGIN = "https://development.calendar.sharadox.com";
// The keys are the account site's, on the same branch: the product keeps no secret of its own for them.
const ACCOUNT = "https://development.account.sharadox.com";
const UNLOCKED = { identifier: "a", keypairs: { encryption: {}, signing: {} } };
const refuse = (reason: string) => Promise.reject(new unlock.AccountKeyUnlockError(reason));
const PHRASE = Array.from({ length: 24 }, (_, index) => `word${index + 1}`);

afterEach(cleanup);
beforeEach(() => unlock.unlockAccountKey.mockReset());

const show = async (onUnlock = vi.fn(), locale: "en" | "pt" = "en") => {
  await act(async () =>
    render(
      <ToastProvider label="Communications" dismissLabel="Dismiss">
        <EncryptionUnlock locale={locale} applicationOrigin={ORIGIN} onUnlock={onUnlock} />
      </ToastProvider>,
    ),
  );
  return onUnlock;
};
const alerts = () =>
  screen
    .queryAllByRole("alert")
    .map((alert) => alert.textContent)
    .join(" ");

test("a device kept unlocked opens at once, without asking anything", async () => {
  unlock.unlockAccountKey.mockResolvedValueOnce(UNLOCKED);
  const onUnlock = await show();
  expect(unlock.unlockAccountKey).toHaveBeenCalledWith({ method: "device", origin: ACCOUNT });
  expect(onUnlock).toHaveBeenCalledWith(UNLOCKED);
});

test("while it checks the device, the screen shows with its actions disabled", async () => {
  unlock.unlockAccountKey.mockReturnValueOnce(new Promise(() => {}));
  await show();
  expect(screen.getByRole("heading", { name: "Your Data Is Locked" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Checking This Device…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Use Your Recovery Phrase" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("checkbox", { name: "Keep This Device Unlocked" }) as HTMLInputElement).disabled).toBe(true);
});

test("locked: Unlock With a Passkey, kept unlocked when asked, the plain warning, and a refusal said", async () => {
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("device"));
  const onUnlock = await show();
  expect(screen.getByText(/your data is lost for good/)).toBeTruthy();
  expect(
    screen.getByText("Only on a device that is yours: it opens your data by itself until you lock it or sign out."),
  ).toBeTruthy();
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("passkey"));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  expect(alerts()).toContain("Your passkey app couldn't use this passkey.");
  expect(onUnlock).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Keep This Device Unlocked" })));
  unlock.unlockAccountKey.mockResolvedValueOnce(UNLOCKED);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  expect(unlock.unlockAccountKey).toHaveBeenLastCalledWith({ method: "passkey", keepUnlocked: true, origin: ACCOUNT });
  expect(onUnlock).toHaveBeenCalledWith(UNLOCKED);
});

test("a passkey that fails opens the recovery phrase at once, saying why in place with Account Settings; a cancel says nothing", async () => {
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("device"));
  await show();
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("canceled"));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  expect(alerts()).toBe("");
  expect(screen.queryByRole("group", { name: "Your Recovery Phrase" })).toBeNull();
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("passkey"));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  const phrase = screen.getByRole("group", { name: "Your Recovery Phrase" });
  const said =
    "Your passkey app couldn't use this passkey. Unlock with your recovery phrase, or add another passkey in Account Settings.";
  expect(within(phrase).getByText(said)).toBeTruthy();
  expect(within(phrase).getByRole("link", { name: "Account Settings" }).getAttribute("href")).toBe(`${ACCOUNT}/en`);
  // The authenticator's own error never shows.
  expect(document.body.textContent).not.toContain("AuthenticatorError");
});

test("the passkey failure in Portuguese", async () => {
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("device"));
  await show(vi.fn(), "pt");
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("passkey"));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Desbloquear com uma Chave de Acesso" })));
  const phrase = screen.getByRole("group", { name: "A Sua Frase de Recuperação" });
  expect(
    within(phrase).getByText(
      "A sua aplicação de chaves de acesso não conseguiu usar esta chave de acesso. Desbloqueie com a sua frase de recuperação, ou adicione outra chave de acesso nas Definições da Conta.",
    ),
  ).toBeTruthy();
  expect(within(phrase).getByRole("link", { name: "Definições da Conta" }).getAttribute("href")).toBe(`${ACCOUNT}/pt`);
});

test("the recovery phrase: 24 boxes, a pasted phrase fills them all, Unlock only once all are there", async () => {
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("device"));
  const onUnlock = await show();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Use Your Recovery Phrase" })));
  const grid = screen.getByRole("group", { name: "Your Recovery Phrase" });
  const boxes = within(grid).getAllByRole("textbox") as HTMLInputElement[];
  expect(boxes).toHaveLength(24);
  const button = () => within(grid).getByRole("button", { name: "Unlock" }) as HTMLButtonElement;
  expect(button().disabled).toBe(true);
  await act(async () => fireEvent.change(boxes[1]!, { target: { value: "second" } }));
  expect(boxes[1]!.value).toBe("second");
  // A few words pasted in a box fill it and the ones after it.
  await act(async () => fireEvent.change(boxes[2]!, { target: { value: "third fourth" } }));
  expect(boxes.slice(0, 5).map((box) => box.value)).toEqual(["", "second", "third", "fourth", ""]);
  await act(async () => fireEvent.change(boxes[0]!, { target: { value: `  ${PHRASE.join("  ")} ` } }));
  expect(boxes.map((box) => box.value)).toEqual(PHRASE);
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("phrase"));
  await act(async () => fireEvent.click(button()));
  expect(alerts()).toContain("That recovery phrase doesn't open your data.");
  // Anything else (the network gone) says it went wrong.
  unlock.unlockAccountKey.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await act(async () => fireEvent.click(button()));
  expect(alerts()).toContain("Something went wrong. Please try again.");
  unlock.unlockAccountKey.mockResolvedValueOnce(UNLOCKED);
  await act(async () => fireEvent.click(button()));
  expect(unlock.unlockAccountKey).toHaveBeenLastCalledWith({
    method: "recovery-phrase",
    phrase: PHRASE.join(" "),
    keepUnlocked: false,
    origin: ACCOUNT,
  });
  expect(onUnlock).toHaveBeenCalledWith(UNLOCKED);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Use Your Recovery Phrase" })));
  expect(screen.queryByRole("group", { name: "Your Recovery Phrase" })).toBeNull();
});

test("no keys yet: Set Up Encryption, in the account site's Encryption area on the same branch", async () => {
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("not-set-up"));
  await show(vi.fn(), "pt");
  expect(screen.getByRole("heading", { name: "A Encriptação Ainda Não Está Configurada" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Configurar Encriptação" }).getAttribute("href")).toBe(
    "https://development.account.sharadox.com/pt/encryption",
  );
  expect(screen.queryByRole("button", { name: "Desbloquear com uma Chave de Acesso" })).toBeNull();
});

test("signed out, it says to sign in", async () => {
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("access"));
  await show();
  expect(screen.getByText("Sign in to open your data.")).toBeTruthy();
});

test("a page left before the device answered changes nothing", async () => {
  let fail: (error: Error) => void = () => {};
  unlock.unlockAccountKey.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
  await show();
  cleanup();
  await act(async () => fail(new unlock.AccountKeyUnlockError("device")));
  expect(screen.queryByRole("heading")).toBeNull();
});

/** A site on another domain (application.micaelpires.com) serving the key routes itself, signed in with the Sharadox Account. */
const showElsewhere = async (onUnlock = vi.fn()) => {
  await act(async () =>
    render(
      <ToastProvider label="Communications" dismissLabel="Dismiss">
        <EncryptionUnlock
          locale="en"
          applicationOrigin="https://development.application.micaelpires.com"
          keyOrigin="https://development.application.micaelpires.com"
          accountOrigin="https://development.account.sharadox.com"
          onUnlock={onUnlock}
        />
      </ToastProvider>,
    ),
  );
  return onUnlock;
};

test("keyOrigin: the keys from the site's own key routes, every way of unlocking", async () => {
  const keys = "https://development.application.micaelpires.com";
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("device"));
  await showElsewhere();
  expect(unlock.unlockAccountKey).toHaveBeenLastCalledWith({ method: "device", origin: keys });
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("passkey"));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unlock With a Passkey" })));
  expect(unlock.unlockAccountKey).toHaveBeenLastCalledWith({ method: "passkey", keepUnlocked: false, origin: keys });
  const phrase = screen.getByRole("group", { name: "Your Recovery Phrase" });
  // accountOrigin: Account Settings on the account site that owns the account, not the site's domain.
  expect(within(phrase).getByRole("link", { name: "Account Settings" }).getAttribute("href")).toBe(
    "https://development.account.sharadox.com/en",
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Word 1" }), { target: { value: PHRASE.join(" ") } });
  unlock.unlockAccountKey.mockResolvedValueOnce(UNLOCKED);
  await act(async () => fireEvent.click(within(phrase).getByRole("button", { name: "Unlock" })));
  expect(unlock.unlockAccountKey).toHaveBeenLastCalledWith({
    method: "recovery-phrase",
    phrase: PHRASE.join(" "),
    keepUnlocked: false,
    origin: keys,
  });
});

test("accountOrigin: Set Up Encryption on the account site that owns the account", async () => {
  unlock.unlockAccountKey.mockImplementationOnce(() => refuse("not-set-up"));
  await showElsewhere();
  expect(screen.getByRole("link", { name: "Set Up Encryption" }).getAttribute("href")).toBe(
    "https://development.account.sharadox.com/en/encryption",
  );
});
