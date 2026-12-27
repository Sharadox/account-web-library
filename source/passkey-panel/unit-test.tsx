// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { PasskeyPanel } from "@sharadox/account-web-library/passkey-panel";
import type { ListedPasskey, PasskeyPanelProperties } from "@sharadox/account-web-library/passkey-panel/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";
import type { Page } from "@sharadox/account-web-library/page/type";

const passkeyBrowser = vi.hoisted(() => ({ registerPasskey: vi.fn() }));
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

const phone: ListedPasskey = {
  authenticationMethodId: "m1",
  passkeyId: "p1",
  required: false,
  prf: true,
  createdAt: "2026-07-01T12:05:00.000Z",
};
const key: ListedPasskey = { ...phone, authenticationMethodId: "m2", passkeyId: "p2", prf: false };
const options = {
  challenge: "c",
  rp: { name: "Example" },
  user: { id: "u", name: "ana", displayName: "ana" },
  pubKeyCredParams: [],
};

const panel = (properties: Partial<PasskeyPanelProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <PasskeyPanel
      locale="en"
      passkeys={Promise.resolve({ items: [phone, key], nextCursor: null })}
      readPasskeyPage={vi.fn()}
      startPasskeyRegistration={vi.fn(async () => ({ options }))}
      completePasskeyRegistration={vi.fn(async () => null)}
      deletePasskey={vi.fn(async () => null)}
      setRequired={vi.fn(async () => null)}
      {...properties}
    />
  </ToastProvider>
);

test("while they are on their way: a card of skeletons, everything disabled", () => {
  render(panel({ passkeys: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Add Passkey" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("switch", { name: "Required" }) as HTMLButtonElement).disabled).toBe(true);
});

test("none yet: says so", async () => {
  await act(async () => render(panel({ passkeys: Promise.resolve({ items: [], nextCursor: null }) })));
  expect(screen.getByText("No passkey yet.")).toBeTruthy();
});

test("one card each: when it was added, whether it can open encrypted data, Required (back if refused)", async () => {
  const setRequired = vi.fn().mockResolvedValueOnce({ reason: "who-knows" }).mockResolvedValue(null);
  await act(async () => render(panel({ setRequired })));
  const [first, second] = screen.getAllByRole("listitem");
  expect(first!.textContent).toContain("Passkey");
  expect(first!.textContent).toContain("Jul 1, 2026, 1:05 PM");
  expect(first!.textContent).toContain("Can Open Your Encrypted Data");
  expect(second!.textContent).toContain("Can't Open Your Encrypted Data");
  const required = within(first!).getByRole("switch", { name: "Required" });
  await act(async () => fireEvent.click(required));
  expect(setRequired).toHaveBeenCalledWith({ authenticationMethodId: "m1", required: true });
  expect(screen.getByText("Something went wrong. Please try again.")).toBeTruthy();
  await act(async () => fireEvent.click(required));
  expect(screen.getByText("Saved.")).toBeTruthy();
});

test("Delete asks first; then it goes at once, and comes back if refused", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const deletePasskey = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(panel({ deletePasskey })));
  fireEvent.click(within(screen.getAllByRole("listitem")[0]!).getByRole("button", { name: "Delete" }));
  expect(screen.getByRole("heading", { name: "Delete This Passkey?" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(deletePasskey).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getAllByRole("listitem")[0]!).getByRole("button", { name: "Delete" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  expect(deletePasskey).toHaveBeenCalledWith("m1");
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  await act(async () => finish({ reason: "who-knows" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  deletePasskey.mockResolvedValueOnce(null);
  fireEvent.click(within(screen.getAllByRole("listitem")[0]!).getByRole("button", { name: "Delete" }));
  await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" })));
  expect(screen.getByText("Deleted.")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
});

test("Add Passkey: the device makes it, the new one shows at once; a cancel, a refusal and a failed start say so", async () => {
  const prfOutput = new Uint8Array(32).fill(9);
  passkeyBrowser.registerPasskey
    .mockReset()
    .mockRejectedValueOnce(new Error("NotAllowedError"))
    .mockResolvedValue({ response: { id: "new" }, prfOutput });
  const startPasskeyRegistration = vi
    .fn()
    .mockResolvedValueOnce({ reason: "who-knows" })
    .mockResolvedValue({ options });
  const completePasskeyRegistration = vi
    .fn()
    .mockResolvedValueOnce({ reason: "passkey-known" })
    .mockResolvedValue(null);
  const onPasskeyAdded = vi.fn();
  await act(async () => render(panel({ startPasskeyRegistration, completePasskeyRegistration, onPasskeyAdded })));
  const add = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Passkey" })));
  await add();
  expect(screen.getByText("Something went wrong. Please try again.")).toBeTruthy();
  await add();
  expect(passkeyBrowser.registerPasskey).toHaveBeenCalledWith(options);
  expect(screen.getByText("Your passkey didn't answer. Try again, or use another way.")).toBeTruthy();
  await add();
  expect(completePasskeyRegistration).toHaveBeenCalledWith({ response: { id: "new" }, required: false });
  expect(JSON.stringify(completePasskeyRegistration.mock.calls)).not.toContain("9,9,9");
  expect(screen.getByText("That passkey is already on your Account.")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  await add();
  expect(screen.getByText("Added.")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getAllByRole("listitem")[2]!.textContent).toContain("Saving…");
  expect(onPasskeyAdded).toHaveBeenCalledWith(prfOutput);
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: Page<ListedPasskey>) => void = () => {};
  const readPasskeyPage = vi.fn(() => new Promise<Page<ListedPasskey>>((resolve) => (finish = resolve)));
  await act(async () =>
    render(panel({ readPasskeyPage, passkeys: Promise.resolve({ items: [phone], nextCursor: "2" }) })),
  );
  act(() => scroll.reveal());
  expect(readPasskeyPage).toHaveBeenCalledWith("2");
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  await act(async () => finish({ items: [{ ...key, authenticationMethodId: "m3" }], nextCursor: null }));
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
});

test("a device that gives no PRF output at once hands nothing on", async () => {
  passkeyBrowser.registerPasskey.mockReset().mockResolvedValue({ response: { id: "new" }, prfOutput: null });
  const onPasskeyAdded = vi.fn();
  await act(async () => render(panel({ onPasskeyAdded })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Passkey" })));
  expect(screen.getByText("Added.")).toBeTruthy();
  expect(onPasskeyAdded).not.toHaveBeenCalled();
});

test("what a Role prohibits (adding, deleting, requiring) is disabled up front", async () => {
  await act(async () =>
    render(
      withProhibitions(
        panel({}),
        ["passkey", "create"],
        ["passkey", "delete"],
        ["authentication-method-requirement", "write"],
      ),
    ),
  );
  expect(isProhibited(screen.getByRole("button", { name: "Add Passkey" }))).toBe(true);
  for (const button of screen.getAllByRole("button", { name: "Delete" })) expect(isProhibited(button)).toBe(true);
  for (const control of screen.getAllByRole("switch")) expect(isProhibited(control)).toBe(true);
});
