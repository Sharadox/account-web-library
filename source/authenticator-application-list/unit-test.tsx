// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { AuthenticatorApplicationList } from "@sharadox/account-web-library/authenticator-application-list";
import type {
  AuthenticatorApplicationListProperties,
  ListedAuthenticatorApplication,
} from "@sharadox/account-web-library/authenticator-application-list/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const phone: ListedAuthenticatorApplication = {
  authenticationMethodId: "m1",
  required: false,
  createdAt: "2026-07-01T12:05:00.000Z",
};
const setup = { ticket: "t", uri: "otpauth://totp/Example:ana?secret=JBSWY3DPEHPK3PXP", secret: "JBSWY3DPEHPK3PXP" };

const list = (properties: Partial<AuthenticatorApplicationListProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <AuthenticatorApplicationList
      locale="en"
      authenticatorApplications={Promise.resolve({ items: [phone], nextCursor: null })}
      startAuthenticatorApplication={vi.fn(async () => setup)}
      confirmAuthenticatorApplication={vi.fn(async () => null)}
      removeAuthenticatorApplication={vi.fn(async () => null)}
      setRequired={vi.fn(async () => null)}
      readAuthenticatorApplicationPage={vi.fn()}
      {...properties}
    />
  </ToastProvider>
);

const paste = (text: string) =>
  fireEvent.paste(
    screen.getAllByRole("textbox", { hidden: true }).find((box) => box.getAttribute("inputmode") === "numeric")!,
    { clipboardData: { getData: () => text } },
  );

test("while they are on their way: a card of skeletons, its switch and buttons disabled", () => {
  render(list({ authenticatorApplications: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Add Authenticator Application" }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  expect((screen.getByRole("switch", { name: "Required" }) as HTMLButtonElement).disabled).toBe(true);
});

test("none yet: says so", async () => {
  await act(async () => render(list({ authenticatorApplications: Promise.resolve({ items: [], nextCursor: null }) })));
  expect(screen.getByText("No Authenticator Application yet.")).toBeTruthy();
});

test("one card each: when it was added, Required (back if refused), Remove (back if refused)", async () => {
  const setRequired = vi.fn(async (): Promise<ScreenAnswer> => null);
  let finish: (answer: ScreenAnswer) => void = () => {};
  const removeAuthenticatorApplication = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(list({ setRequired, removeAuthenticatorApplication })));
  const card = screen.getByRole("listitem");
  expect(card.textContent).toContain("Authenticator Application");
  expect(card.textContent).toContain("Jul 1, 2026, 1:05 PM");
  await act(async () => fireEvent.click(within(card).getByRole("switch", { name: "Required" })));
  expect(setRequired).toHaveBeenCalledWith({ authenticationMethodId: "m1", required: true });
  expect(screen.getByText("Saved.")).toBeTruthy();
  fireEvent.click(within(card).getByRole("button", { name: "Remove" }));
  expect(removeAuthenticatorApplication).toHaveBeenCalledWith("m1");
  expect(screen.queryByRole("listitem")).toBeNull();
  await act(async () => finish({ reason: "who-knows" }));
  expect(screen.getByRole("listitem")).toBeTruthy();
  removeAuthenticatorApplication.mockResolvedValueOnce(null);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove" })));
  expect(screen.getByText("Removed.")).toBeTruthy();
  expect(screen.queryByRole("listitem")).toBeNull();
});

test("Add: the QR code and the key to copy, then the code it shows; the new one shows at once", async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const confirmAuthenticatorApplication = vi.fn(async ({ code }: { code: string }): Promise<ScreenAnswer> =>
    code === "111111" ? { reason: "incorrect" } : null,
  );
  await act(async () => render(list({ confirmAuthenticatorApplication })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Authenticator Application" })));
  expect(screen.getByRole("heading", { name: "Add Authenticator Application" })).toBeTruthy();
  expect(screen.getByRole("img", { name: "QR Code" })).toBeTruthy();
  expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy" })));
  expect(writeText).toHaveBeenCalledWith("JBSWY3DPEHPK3PXP");
  await act(async () => paste("111111"));
  expect(screen.getByRole("alert").textContent).toBe("That code isn't right.");
  await act(async () => paste("123456"));
  expect(confirmAuthenticatorApplication).toHaveBeenLastCalledWith({ ticket: "t", code: "123456", required: false });
  expect(screen.getByText("Added.")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getAllByRole("listitem")[1]!.textContent).toContain("Saving…");
});

test("a refused setup is notified; closing the dialog leaves things as they were", async () => {
  const startAuthenticatorApplication = vi.fn().mockResolvedValueOnce({ reason: "who-knows" }).mockResolvedValue(setup);
  await act(async () => render(list({ startAuthenticatorApplication })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Authenticator Application" })));
  expect(screen.getByText("Something went wrong. Please try again.")).toBeTruthy();
  expect(screen.queryByRole("img", { name: "QR Code" })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add Authenticator Application" })));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("img", { name: "QR Code" })).toBeNull();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: { items: ListedAuthenticatorApplication[]; nextCursor: null }) => void = () => {};
  const readAuthenticatorApplicationPage = vi.fn(
    () => new Promise<{ items: ListedAuthenticatorApplication[]; nextCursor: null }>((resolve) => (finish = resolve)),
  );
  await act(async () =>
    render(
      list({
        readAuthenticatorApplicationPage,
        authenticatorApplications: Promise.resolve({ items: [phone], nextCursor: "2" }),
      }),
    ),
  );
  act(() => scroll.reveal());
  expect(readAuthenticatorApplicationPage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () =>
    finish({
      items: [{ ...phone, authenticationMethodId: "m2", createdAt: "2026-08-01T12:05:00.000Z" }],
      nextCursor: null,
    }),
  );
  expect(screen.getByText("Aug 1, 2026, 1:05 PM", { exact: false })).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});

test("what a Role prohibits (adding, removing, requiring) is disabled up front, with why", async () => {
  await act(async () =>
    render(
      withProhibitions(
        list({}),
        ["authenticator-application", "create"],
        ["authenticator-application", "delete"],
        ["authentication-method-requirement", "write"],
      ),
    ),
  );
  const [add] = screen.getAllByRole("button", { name: /Add/ });
  expect(isProhibited(add!)).toBe(true);
  for (const button of screen.getAllByRole("button", { name: "Remove" })) expect(isProhibited(button)).toBe(true);
  for (const control of screen.getAllByRole("switch")) expect(isProhibited(control)).toBe(true);
});
