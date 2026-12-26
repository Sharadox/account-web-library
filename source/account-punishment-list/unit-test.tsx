// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { AccountPunishmentList } from "@sharadox/account-web-library/account-punishment-list";
import type {
  AccountPunishmentListProperties,
  AccountPunishmentView,
} from "@sharadox/account-web-library/account-punishment-list/type";
import { WayRefusalProvider } from "@sharadox/account-web-library/way-refusal";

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

const punishments: AccountPunishmentView[] = [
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
    punishmentIdentifier: "mute",
    applicationIdentifier: "shop",
    ruleIdentifier: "fraud",
    endsAt: null,
    reviewCount: 2,
  },
];

const list = (properties: Partial<AccountPunishmentListProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <AccountPunishmentList
      locale="en"
      punishments={Promise.resolve(punishments)}
      words={{ "shop.spam": "No Spam" }}
      requestPunishmentReview={vi.fn(async () => null)}
      {...properties}
    />
  </ToastProvider>
);

test("while the Punishments are on their way: a card with skeletons for its values, its button disabled", () => {
  render(list({ punishments: new Promise(() => {}) }));
  expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  expect((screen.getByRole("button", { name: "Ask for a Punishment Review" }) as HTMLButtonElement).disabled).toBe(
    true,
  );
});

test("each Punishment in force: its Rule, what it is, the countdown to its end (or Permanent), the Reviews left", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-06T10:00:00.000Z"), toFake: ["Date", "setInterval", "clearInterval"] });
  await act(async () => render(list({})));
  const [first, second] = screen.getAllByRole("article");
  expect(within(first!).getByText("No Spam")).toBeTruthy();
  expect(within(first!).getByText("Ban")).toBeTruthy();
  expect(within(first!).getByText("1d 01:01:01")).toBeTruthy();
  act(() => vi.advanceTimersByTime(1_000));
  expect(within(first!).getByText("1d 01:01:00")).toBeTruthy();
  expect(within(first!).getByText("1")).toBeTruthy();
  expect(within(second!).getByText("fraud")).toBeTruthy();
  expect(within(second!).getByText("mute")).toBeTruthy();
  expect(within(second!).getByText("Permanent")).toBeTruthy();
  expect(within(second!).getByText("0")).toBeTruthy();
  expect(
    (within(second!).getByRole("button", { name: "Ask for a Punishment Review" }) as HTMLButtonElement).disabled,
  ).toBe(true);
});

test("none in force says so", async () => {
  await act(async () => render(list({ punishments: Promise.resolve([]) })));
  expect(screen.getByText("No Punishments.")).toBeTruthy();
  expect(screen.queryAllByRole("article")).toHaveLength(0);
});

test("asking for a Punishment Review: the statement in a dialog, one fewer left at once, back if refused", async () => {
  const requestPunishmentReview = vi.fn().mockResolvedValueOnce({ reason: "limit" }).mockResolvedValueOnce(null);
  await act(async () => render(list({ requestPunishmentReview })));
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

test("when a Role prohibits asking, the button is disabled up front with the reason", async () => {
  await act(async () =>
    render(
      <WayRefusalProvider
        locale="en"
        answers={Promise.resolve([
          { actionIdentifier: "punishment-review", way: "create", allowed: false, reason: "prohibition" },
        ])}
      >
        {list({})}
      </WayRefusalProvider>,
    ),
  );
  const first = screen.getAllByRole("article")[0]!;
  expect(
    (within(first).getByRole("button", { name: "Ask for a Punishment Review" }) as HTMLButtonElement).disabled,
  ).toBe(true);
  expect(within(first).getByRole("tooltip", { hidden: true }).textContent).toBe("One of your Roles prohibits that.");
});
