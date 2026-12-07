// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { BanScreen } from "@sharadox/account-web-library/ban-screen";
import type { BanScreenProperties, BanView } from "@sharadox/account-web-library/ban-screen/type";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const ban: BanView = {
  endsAt: "2026-12-07T11:01:01.000Z",
  punishments: [
    {
      issuedPunishmentId: "p1",
      punishmentIdentifier: "ban",
      applicationIdentifier: "shop",
      ruleIdentifier: "spam",
      endsAt: "2026-12-07T11:01:01.000Z",
      reviewCount: 1,
    },
    {
      issuedPunishmentId: "p2",
      punishmentIdentifier: "ban",
      applicationIdentifier: "shop",
      ruleIdentifier: "fraud",
      endsAt: null,
      reviewCount: 2,
    },
  ],
};

const banScreen = (properties: Partial<BanScreenProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <BanScreen
      locale="en"
      ban={Promise.resolve(ban)}
      words={{ "shop.spam": "No Spam" }}
      requestPunishmentReview={vi.fn(async () => null)}
      deleteAccount={vi.fn(async () => null)}
      signOut={vi.fn(async () => {})}
      addAccountHref="/en/account/authentication"
      {...properties}
    />
  </ToastProvider>
);

test("while the Ban is on its way: the screen at once, skeletons for its values, its buttons disabled", () => {
  render(banScreen({ ban: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Your Account Is Under a Ban");
  expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  expect((screen.getByRole("button", { name: "Ask for a Punishment Review" }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  expect((screen.getByRole("button", { name: "Delete Account" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Sign Out" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("link", { name: "Add Account" }).getAttribute("href")).toBe("/en/account/authentication");
});

test("counts down to the end of the Ban; each Punishment's Rule, and the Punishment Reviews left", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-06T10:00:00.000Z"), toFake: ["Date", "setInterval", "clearInterval"] });
  await act(async () => render(banScreen({})));
  expect(screen.getByText("1d 01:01:01")).toBeTruthy();
  act(() => vi.advanceTimersByTime(1_000));
  expect(screen.getByText("1d 01:01:00")).toBeTruthy();
  const [first, second] = screen.getAllByRole("article");
  expect(within(first!).getByText("No Spam")).toBeTruthy();
  expect(within(first!).getByText("1")).toBeTruthy();
  expect(within(second!).getByText("fraud")).toBeTruthy();
  expect(within(second!).getByText("0")).toBeTruthy();
  expect(
    (within(second!).getByRole("button", { name: "Ask for a Punishment Review" }) as HTMLButtonElement).disabled,
  ).toBe(true);
});

test("a permanent Ban says so", async () => {
  await act(async () => render(banScreen({ ban: Promise.resolve({ endsAt: null, punishments: [] }) })));
  expect(screen.getByText("Permanent Ban")).toBeTruthy();
  expect(screen.queryAllByRole("article")).toHaveLength(0);
});

test("asking for a Punishment Review: the statement in a dialog, one fewer left at once, back if refused", async () => {
  const requestPunishmentReview = vi.fn().mockResolvedValueOnce({ reason: "limit" }).mockResolvedValueOnce(null);
  await act(async () => render(banScreen({ requestPunishmentReview })));
  const first = screen.getAllByRole("article")[0]!;
  const ask = () => fireEvent.click(within(first).getByRole("button", { name: "Ask for a Punishment Review" }));
  ask();
  const dialog = screen.getByRole("dialog");
  const send = within(dialog).getByRole("button", { name: "Send" }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  const statement = within(dialog).getByRole("textbox", { name: "Why Should This Punishment Be Reviewed?" });
  expect(statement.getAttribute("maxlength")).toBe("2000");
  const hint = document.getElementById(statement.getAttribute("aria-describedby")!);
  expect(hint?.textContent).toBe("Say why in 1 to 2000 characters.");
  fireEvent.change(statement, { target: { value: "It was a mistake." } });
  await act(async () => fireEvent.click(send));
  expect(requestPunishmentReview).toHaveBeenCalledWith({ issuedPunishmentId: "p1", statement: "It was a mistake." });
  expect(screen.getByText("A Punishment can be reviewed at most twice.")).toBeTruthy();
  expect(within(first).getByText("1")).toBeTruthy();
  ask();
  fireEvent.change(screen.getByRole("textbox", { name: "Why Should This Punishment Be Reviewed?" }), {
    target: { value: "Please." },
  });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
  expect(within(first).getByText("0")).toBeTruthy();
  expect(screen.getByText("Your Punishment Review was asked for.")).toBeTruthy();
  ask();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  ask();
  fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
});

test("Delete Account asks first; Sign Out sends its form", async () => {
  const deleteAccount = vi.fn(async () => null);
  const signOut = vi.fn(async () => {});
  await act(async () => render(banScreen({ deleteAccount, signOut })));
  fireEvent.click(screen.getByRole("button", { name: "Delete Account" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText(/Deletes your Account/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(deleteAccount).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("button", { name: "Delete Account" })[0]!);
  fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
  expect(deleteAccount).not.toHaveBeenCalled();
  // The screen's own button comes first (the dialog is still leaving).
  fireEvent.click(screen.getAllByRole("button", { name: "Delete Account" })[0]!);
  await act(async () =>
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete Account" })),
  );
  expect(deleteAccount).toHaveBeenCalledOnce();
  expect(screen.getByText("Deleted.")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
  expect(signOut).toHaveBeenCalledOnce();
});

test("what a banned Account can still do besides (its data, its Communication settings) shows below, at once", () => {
  render(
    banScreen({
      ban: new Promise(() => {}),
      children: <section aria-label="Download Data">Download</section>,
    }),
  );
  expect(screen.getByRole("region", { name: "Download Data" }).textContent).toBe("Download");
});
