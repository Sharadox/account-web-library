// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { AccountDeleteCard } from "@sharadox/account-web-library/account-delete-card";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

afterEach(cleanup);
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const card = (identifier: Promise<string>, deleteAccount = vi.fn(async (): Promise<ScreenAnswer> => null)) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <AccountDeleteCard locale="en" identifier={identifier} deleteAccount={deleteAccount} />
  </ToastProvider>
);

test("while the Identifier is on its way, Delete Account waits", () => {
  render(card(new Promise(() => {})));
  expect((screen.getByRole("button", { name: "Delete Account" }) as HTMLButtonElement).disabled).toBe(true);
});

test("Delete Account asks for the Identifier, typed in any case; a refusal says why, Cancel closes", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const deleteAccount = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(card(Promise.resolve("Ana"), deleteAccount)));
  fireEvent.click(screen.getByRole("button", { name: "Delete Account" }));
  const confirm = () =>
    screen.getByRole("textbox").closest("form")!.querySelector("button[type=submit]") as HTMLButtonElement;
  expect(confirm().disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Type Your Identifier to Confirm" }), {
    target: { value: "ana" },
  });
  expect(confirm().disabled).toBe(false);
  fireEvent.click(confirm());
  expect(confirm().getAttribute("aria-busy")).toBe("true");
  await act(async () => finish({ reason: "file-storage" }));
  expect(screen.getByText("The files couldn't be deleted just now. Please try again.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("textbox")).toBeNull();
  deleteAccount.mockResolvedValueOnce(null);
  fireEvent.click(screen.getByRole("button", { name: "Delete Account" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "ANA" } });
  await act(async () => fireEvent.submit(screen.getByRole("textbox").closest("form")!));
  expect(screen.getByText("Deleted.")).toBeTruthy();
});

test("when a Role prohibits deleting the Account, its button is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(card(Promise.resolve("ana")), ["account", "delete"])));
  expect(isProhibited(screen.getByRole("button", { name: "Delete Account" }))).toBe(true);
});
