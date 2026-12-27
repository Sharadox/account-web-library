// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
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
  type: "human",
  applicationIdentifier: "example",
  actions: [],
};
const key: ListedAccessView = {
  id: "b",
  createdAt: "2026-12-02T10:00:00.000Z",
  expiresAt: null,
  current: false,
  type: "artificial-intelligence",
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
      setAccessType={vi.fn(async () => null)}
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

test("one card per Access: its type, dates, the current one marked, its Application and specific Actions", async () => {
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
  const buttons = [
    ...screen.getAllByRole("button", { name: "Delete" }),
    screen.getByRole("button", { name: "Sign Out of All" }),
  ];
  expect(buttons).toHaveLength(3);
  for (const button of buttons) expect(isProhibited(button)).toBe(true);
  for (const button of screen.getAllByRole("button", { name: "Edit" })) expect(isProhibited(button)).toBe(false);
});

test("the type is edited on its card: Edit, a choice of the three, Save shows it at once; a refusal says why", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const setAccessType = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(list({ setAccessType })));
  const first = () => screen.getAllByRole("article")[0]!;
  expect(within(first()).getByRole("heading", { name: "Type" })).toBeTruthy();
  fireEvent.click(within(first()).getByRole("button", { name: "Edit" }));
  const choice = within(first()).getByRole("combobox", { name: "Type" });
  expect(choice.textContent).toContain("Human");
  fireEvent.click(choice);
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Human",
    "Artificial Intelligence",
    "Application",
  ]);
  fireEvent.click(screen.getByRole("option", { name: "Application" }));
  fireEvent.click(within(first()).getByRole("button", { name: "Save" }));
  expect(setAccessType).toHaveBeenCalledWith("a", "application");
  const summary = () => first().querySelector('[data-part="summary"]')!.textContent;
  // At once, marked as saving.
  expect(summary()).toContain("Application");
  expect(within(first()).getByRole("status").textContent).toBe("Saving…");
  await act(async () => finish({ reason: "prohibition" }));
  expect(within(first()).getByRole("alert").textContent).toBe("One of your Roles prohibits that.");
  fireEvent.click(within(first()).getByRole("button", { name: "Save" }));
  await act(async () => finish(null));
  expect(summary()).toContain("Application");
  expect(summary()).not.toContain("Human");
  expect(within(first()).queryByRole("alert")).toBeNull();
});

test("when a Role prohibits writing Access types, every type's Edit is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(list(), ["access-type", "write"])));
  const edits = screen.getAllByRole("button", { name: "Edit" });
  expect(edits).toHaveLength(2);
  for (const button of edits) expect(isProhibited(button)).toBe(true);
  for (const button of screen.getAllByRole("button", { name: "Delete" })) expect(isProhibited(button)).toBe(false);
});

test("each type's words in Portuguese too", async () => {
  const application: ListedAccessView = { ...key, id: "c", type: "application" };
  await act(async () =>
    render(list({ locale: "pt", accesses: Promise.resolve({ items: [browser, key, application], nextCursor: null }) })),
  );
  const cards = screen.getAllByRole("article");
  for (const card of cards) expect(within(card).getByRole("heading", { name: "Tipo" })).toBeTruthy();
  expect(within(cards[0]!).getByText("Humano")).toBeTruthy();
  expect(within(cards[1]!).getByText("Inteligência Artificial")).toBeTruthy();
  expect(within(cards[2]!).getAllByText("Aplicação").length).toBeGreaterThan(0);
});

test("Edit and Delete are one group of actions on each card, side by side (never two groups at two heights)", async () => {
  await act(async () => render(list()));
  for (const card of screen.getAllByRole("article")) {
    const edit = within(card).getByRole("button", { name: "Edit" });
    const remove = within(card).getByRole("button", { name: "Delete" });
    expect(remove.parentElement).toBe(edit.parentElement);
    // The details sit beside the group, inside the panel's read-only view, so the group is centered on all of them.
    expect(edit.parentElement!.parentElement!.textContent).toContain("Created");
  }
});

test("the current one stays marked while its type is being edited", async () => {
  await act(async () => render(list()));
  const first = () => screen.getAllByRole("article")[0]!;
  fireEvent.click(within(first()).getByRole("button", { name: "Edit" }));
  expect(within(first()).getByRole("combobox", { name: "Type" })).toBeTruthy();
  expect(within(first()).getByText("Current")).toBeTruthy();
});

test("a card whose type list is open needs no rule of its own: the interface Card rises above what follows it", () => {
  // interface-web-library 0.5.12's Card rises while it holds an open list (a browser check there, and on the site).
  const stylesheet = readFileSync("source/access-panel/index.module.scss", "utf8");
  expect(stylesheet).not.toMatch(/aria-expanded|z-index/);
});

test("on a phone every label sits above its value, on every card alike; wider, one grid of labels and values that never reflows per value", () => {
  // A browser check on the site measures it at 320 px.
  const stylesheet = readFileSync("source/access-panel/index.module.scss", "utf8");
  expect(stylesheet).toMatch(
    /\.details \{[^}]*display: grid;[^}]*grid-template-columns: max-content minmax\(0, 1fr\);/,
  );
  expect(stylesheet).toMatch(/\.row \{[^}]*display: contents;/);
  expect(stylesheet).toMatch(
    /@media \(max-width: 560px\) \{\s*\.details \{[^}]*grid-template-columns: minmax\(0, 1fr\);/,
  );
  expect(stylesheet).not.toMatch(/flex-wrap: wrap;\s*align-items: center;\s*gap: 4px 12px;\s*dt/);
});

test("each card shows its Access ID, with what it is for and a copy button, in English and Portuguese", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  await act(async () => render(list()));
  const cards = screen.getAllByRole("article");
  expect(within(cards[1]!).getByText("Access ID")).toBeTruthy();
  expect(within(cards[1]!).getByText("b")).toBeTruthy();
  expect(
    within(cards[1]!).getByText(
      "What names this Access, not a secret: an agent registers its keys with it, and a person shares a folder with it.",
    ),
  ).toBeTruthy();
  await act(async () => fireEvent.click(within(cards[1]!).getByRole("button", { name: "Copy" })));
  expect(writeText).toHaveBeenCalledWith("b");
  cleanup();
  await act(async () => render(list({ locale: "pt" })));
  expect(screen.getAllByText("ID do Acesso")).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: "Copiar" })).toHaveLength(2);
});
