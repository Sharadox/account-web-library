// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { ApplicationAccountList } from "@sharadox/account-web-library/application-account-list";
import type { ApplicationAccountListProperties } from "@sharadox/account-web-library/application-account-list/type";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The Delete of the shop's card. */
const cardDelete = () => within(screen.getAllByRole("listitem")[1]!).getByRole("button", { name: "Delete" });

const applicationAccounts = [
  {
    applicationId: "1",
    identifier: "luis-pires-decor",
    createdAt: "2026-07-01T12:05:00.000Z",
    hosting: true,
    owned: false,
  },
  { applicationId: "2", identifier: "shop", createdAt: "2026-07-01T12:05:00.000Z", hosting: false, owned: true },
];

const list = (properties: Partial<ApplicationAccountListProperties> = {}) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <ApplicationAccountList
      locale="en"
      applicationAccounts={Promise.resolve({ items: applicationAccounts, nextCursor: null })}
      deleteApplicationAccount={vi.fn(async () => null)}
      readApplicationAccountPage={vi.fn()}
      {...properties}
    />
  </ToastProvider>
);

test("while they are on their way: a card with a skeleton", () => {
  render(list({ applicationAccounts: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("one card each; the hosting Application's can't be deleted here, an owned one is marked", async () => {
  await act(async () => render(list()));
  const [hosting, shop] = screen.getAllByRole("listitem");
  expect(within(hosting!).getByText("luis-pires-decor")).toBeTruthy();
  expect(within(hosting!).getByText("This Application: it goes only with your Account.")).toBeTruthy();
  expect(within(hosting!).queryByRole("button", { name: "Delete" })).toBeNull();
  expect(within(shop!).getByText("Yours")).toBeTruthy();
  expect(within(shop!).getByText("Jul 1, 2026, 1:05 PM", { exact: false })).toBeTruthy();
});

test("Delete asks first; confirming takes it away at once, and a refusal brings it back with why", async () => {
  const deleteApplicationAccount = vi
    .fn()
    .mockResolvedValueOnce({ reason: "application-account" })
    .mockResolvedValueOnce(null);
  await act(async () => render(list({ deleteApplicationAccount })));
  fireEvent.click(cardDelete());
  const dialog = screen.getByRole("dialog", { name: "Delete This Application Account?" });
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Delete" })));
  expect(deleteApplicationAccount).toHaveBeenCalledWith("2");
  expect(screen.getByText("You have no Account in that Application.")).toBeTruthy();
  expect(screen.getByText("shop")).toBeTruthy();
  fireEvent.click(cardDelete());
  await act(async () =>
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Delete This Application Account?" })).getByRole("button", {
        name: "Delete",
      }),
    ),
  );
  expect(screen.queryByText("shop")).toBeNull();
  expect(screen.getByText("Deleted.")).toBeTruthy();
});

test("Cancel closes the question and keeps it", async () => {
  const deleteApplicationAccount = vi.fn();
  await act(async () =>
    render(list({ deleteApplicationAccount, applicationAccounts: Promise.resolve({ items: [], nextCursor: null }) })),
  );
  expect(screen.getByText("No Application Accounts.")).toBeTruthy();
  cleanup();
  await act(async () => render(list({ deleteApplicationAccount })));
  fireEvent.click(cardDelete());
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(cardDelete());
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(deleteApplicationAccount).not.toHaveBeenCalled();
  expect(screen.getByText("shop")).toBeTruthy();
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: { items: (typeof applicationAccounts)[number][]; nextCursor: null }) => void = () => {};
  const readApplicationAccountPage = vi.fn(
    () =>
      new Promise<{ items: (typeof applicationAccounts)[number][]; nextCursor: null }>((resolve) => (finish = resolve)),
  );
  await act(async () =>
    render(
      list({
        readApplicationAccountPage,
        applicationAccounts: Promise.resolve({ items: applicationAccounts, nextCursor: "2" }),
      }),
    ),
  );
  act(() => scroll.reveal());
  expect(readApplicationAccountPage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () =>
    finish({ items: [{ ...applicationAccounts[1]!, applicationId: "3", identifier: "blog" }], nextCursor: null }),
  );
  expect(screen.getByText("blog")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});

test("when a Role prohibits deleting Application Accounts, Delete is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(list(), ["application-account", "delete"])));
  expect(isProhibited(cardDelete())).toBe(true);
});
