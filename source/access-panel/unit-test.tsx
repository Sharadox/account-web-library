// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { AccessPanel } from "@sharadox/account-web-library/access-panel";
import type { AccessPanelProperties, ListedAccessView } from "@sharadox/account-web-library/access-panel/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const browser: ListedAccessView = {
  id: "a",
  createdAt: "2026-12-01T10:00:00.000Z",
  expiresAt: "2027-03-01T10:00:00.000Z",
  current: true,
  kind: "human",
  applicationIdentifier: "example",
  actions: [],
};
const key: ListedAccessView = {
  id: "b",
  createdAt: "2026-12-02T10:00:00.000Z",
  expiresAt: null,
  current: false,
  kind: "artificial-intelligence",
  applicationIdentifier: "shop",
  actions: [{ applicationIdentifier: "shop", actionIdentifier: "order", way: "delete" }],
};

const list = (properties: Partial<AccessPanelProperties> = {}) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <AccessPanel
      locale="en"
      accesses={Promise.resolve({ items: [browser, key], nextCursor: null })}
      words={{ shop: "Shop", "shop.order": "Orders" }}
      deleteAccess={vi.fn(async () => null)}
      deleteAllAccesses={vi.fn(async () => null)}
      readAccessPage={vi.fn()}
      {...properties}
    />
  </ToastProvider>
);

test("while the Accesses are on their way: a card with its labels, skeletons for the values, buttons disabled", () => {
  render(list({ accesses: new Promise(() => {}) }));
  expect(screen.getByText("Created")).toBeTruthy();
  expect(screen.getByText("Expires")).toBeTruthy();
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Sign Out of All" }) as HTMLButtonElement).disabled).toBe(true);
});

test("one card per Access: its kind, dates, the current one marked, its Application and specific Actions", async () => {
  await act(async () => render(list()));
  const cards = screen.getAllByRole("article");
  expect(cards).toHaveLength(2);
  expect(within(cards[0]!).getByText("Human")).toBeTruthy();
  expect(within(cards[1]!).getByText("Artificial Intelligence")).toBeTruthy();
  expect(within(cards[0]!).getByText("Current")).toBeTruthy();
  expect(within(cards[0]!).getByText("Dec 1, 2026, 10:00 AM")).toBeTruthy();
  expect(within(cards[0]!).getByText("Mar 1, 2027, 10:00 AM")).toBeTruthy();
  expect(within(cards[0]!).getByText("Everything your Roles permit")).toBeTruthy();
  expect(within(cards[1]!).queryByText("Current")).toBeNull();
  expect(within(cards[1]!).getByText("No Expiration")).toBeTruthy();
  expect(within(cards[1]!).getByText("Shop")).toBeTruthy();
  expect(within(cards[1]!).getByText("Orders · Delete")).toBeTruthy();
});

test("deleting one: a loader on it at once, gone once done; a refusal brings it back and says why", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const deleteAccess = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(list({ deleteAccess })));
  const second = () => screen.getAllByRole("article")[1]!;
  fireEvent.click(within(second()).getByRole("button", { name: "Delete" }));
  expect(deleteAccess).toHaveBeenCalledWith("b");
  expect(within(second()).getByRole("status").textContent).toBe("Deleting…");
  expect(second().getAttribute("aria-busy")).toBe("true");
  await act(async () => finish({ reason: "authorization" }));
  expect(screen.getByText("Your Access isn't allowed to do that.")).toBeTruthy();
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(second().getAttribute("aria-busy")).toBeNull();
  fireEvent.click(within(second()).getByRole("button", { name: "Delete" }));
  await act(async () => finish(null));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.getByText("Deleted.")).toBeTruthy();
});

test("Sign Out of All, with a loader while it runs; no Accesses shows none", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const deleteAllAccesses = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(list({ deleteAllAccesses })));
  fireEvent.click(screen.getByRole("button", { name: "Sign Out of All" }));
  expect(screen.getByRole("button", { name: "Sign Out of All" }).getAttribute("aria-busy")).toBe("true");
  await act(async () => finish(null));
  expect(deleteAllAccesses).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Sign Out of All" }).getAttribute("aria-busy")).toBeNull();
  cleanup();
  await act(async () => render(list({ accesses: Promise.resolve({ items: [], nextCursor: null }) })));
  expect(screen.getByText("None yet.")).toBeTruthy();
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: { items: ListedAccessView[]; nextCursor: null }) => void = () => {};
  const readAccessPage = vi.fn(
    () => new Promise<{ items: ListedAccessView[]; nextCursor: null }>((resolve) => (finish = resolve)),
  );
  await act(async () =>
    render(list({ readAccessPage, accesses: Promise.resolve({ items: [browser], nextCursor: "2" }) })),
  );
  act(() => scroll.reveal());
  expect(readAccessPage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () => finish({ items: [{ ...key, id: "c", applicationIdentifier: "blog" }], nextCursor: null }));
  expect(screen.getByText("blog")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});

test("when a Role prohibits deleting Accesses, every Sign Out is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(list(), ["access", "delete"])));
  const buttons = screen
    .getAllByRole("button")
    .filter((button) => !button.closest('[role="tooltip"]') && button.getAttribute("aria-label") === null);
  expect(buttons.length).toBeGreaterThan(1);
  for (const button of buttons) expect(isProhibited(button)).toBe(true);
});

test("each kind's label in Portuguese too", async () => {
  const application: ListedAccessView = { ...key, id: "c", kind: "application" };
  await act(async () =>
    render(list({ locale: "pt", accesses: Promise.resolve({ items: [browser, key, application], nextCursor: null }) })),
  );
  const cards = screen.getAllByRole("article");
  expect(within(cards[0]!).getByText("Humano")).toBeTruthy();
  expect(within(cards[1]!).getByText("Inteligência Artificial")).toBeTruthy();
  expect(within(cards[2]!).getByText("Aplicação", { selector: "span" })).toBeTruthy();
});
