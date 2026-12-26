// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { CommunicationInbox } from "@sharadox/account-web-library/communication-inbox";
import type { CommunicationInboxProperties } from "@sharadox/account-web-library/communication-inbox/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const communications = [
  {
    id: "1",
    applicationIdentifier: "example",
    identifier: "contact-added",
    createdAt: "2026-12-05T10:00:00.000Z",
    readAt: null,
  },
  {
    id: "2",
    applicationIdentifier: "example",
    identifier: "order-shipped",
    createdAt: "2026-12-04T10:00:00.000Z",
    readAt: "2026-12-04T11:00:00.000Z",
  },
];

const inbox = (properties: Partial<CommunicationInboxProperties> = {}) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <CommunicationInbox
      locale="en"
      communications={Promise.resolve({ items: communications, nextCursor: null })}
      words={{ "contact-added": "An Email Was Added" }}
      markRead={vi.fn(async () => null)}
      deleteCommunication={vi.fn(async () => null)}
      readCommunicationPage={vi.fn()}
      {...properties}
    />
  </ToastProvider>
);

test("while the Communications are on their way: a card with skeletons and its buttons disabled", () => {
  render(inbox({ communications: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(true);
});

test("one card each, unread marked, words by identifier (the identifier itself when unknown)", async () => {
  await act(async () => render(inbox()));
  const [first, second] = screen.getAllByRole("article");
  expect(within(first!).getByText("An Email Was Added")).toBeTruthy();
  expect(within(first!).getByText("Unread")).toBeTruthy();
  expect(within(first!).getByText("Dec 5, 2026, 10:00 AM")).toBeTruthy();
  expect(within(second!).getByText("order-shipped")).toBeTruthy();
  expect(within(second!).getByText("Read")).toBeTruthy();
  expect(within(second!).queryByRole("button", { name: "Mark as Read" })).toBeNull();
});

test("Mark as Read shows at once with a loader; a refusal takes it back", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const markRead = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(inbox({ markRead })));
  const first = () => screen.getAllByRole("article")[0]!;
  fireEvent.click(within(first()).getByRole("button", { name: "Mark as Read" }));
  expect(markRead).toHaveBeenCalledWith(["1"]);
  expect(within(first()).getByText("Read")).toBeTruthy();
  expect(within(first()).getByRole("status").textContent).toBe("Saving…");
  await act(async () => finish({ reason: "none" }));
  expect(within(first()).getByText("Unread")).toBeTruthy();
  fireEvent.click(within(first()).getByRole("button", { name: "Mark as Read" }));
  await act(async () => finish(null));
  expect(within(first()).getByText("Read")).toBeTruthy();
  expect(within(first()).queryByRole("status")).toBeNull();
});

test("Delete: a loader at once, gone once done, back on refusal; the last one gone leaves the empty inbox", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const deleteCommunication = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () =>
    render(
      inbox({
        deleteCommunication,
        communications: Promise.resolve({ items: [communications[1]!], nextCursor: null }),
      }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(deleteCommunication).toHaveBeenCalledWith("2");
  expect(screen.getByRole("article").getAttribute("aria-busy")).toBe("true");
  await act(async () => finish({ reason: "none" }));
  expect(screen.getByRole("article").getAttribute("aria-busy")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await act(async () => finish(null));
  expect(screen.queryByRole("article")).toBeNull();
  expect(screen.getByText("No Communications.")).toBeTruthy();
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: { items: (typeof communications)[number][]; nextCursor: null }) => void = () => {};
  const readCommunicationPage = vi.fn(
    () => new Promise<{ items: (typeof communications)[number][]; nextCursor: null }>((resolve) => (finish = resolve)),
  );
  await act(async () =>
    render(
      inbox({
        readCommunicationPage,
        communications: Promise.resolve({ items: [communications[0]!], nextCursor: "2" }),
      }),
    ),
  );
  act(() => scroll.reveal());
  expect(readCommunicationPage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () => finish({ items: [communications[1]!], nextCursor: null }));
  expect(screen.getByText("order-shipped")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});

test("what a Role prohibits (marking as read, deleting) is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(inbox(), ["communication", "write"], ["communication", "delete"])));
  for (const button of screen.getAllByRole("button", { name: /Mark as Read|Delete/ }))
    expect(isProhibited(button)).toBe(true);
});

test("each worded by its own Application first: one bell holds the Communications of the domain's Applications", async () => {
  await act(async () =>
    render(
      inbox({
        communications: Promise.resolve({
          items: [{ ...communications[1]!, applicationIdentifier: "shop" }],
          nextCursor: null,
        }),
        words: { "order-shipped": "Shipped", "shop.order-shipped": "Your Order Was Shipped" },
      }),
    ),
  );
  expect(within(screen.getByRole("article")).getByText("Your Order Was Shipped")).toBeTruthy();
});
