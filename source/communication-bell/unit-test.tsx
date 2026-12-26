// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { CommunicationBell } from "@sharadox/account-web-library/communication-bell";
import type { BellPage, CommunicationBellProperties } from "@sharadox/account-web-library/communication-bell/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

afterEach(cleanup);

const page = (): BellPage => ({
  unread: 2,
  communications: [
    {
      id: "1",
      applicationIdentifier: "example",
      identifier: "order-shipped",
      createdAt: "2026-11-25T10:00:00.000Z",
      readAt: null,
    },
    {
      id: "2",
      applicationIdentifier: "example",
      identifier: "contact-added",
      createdAt: "2026-11-24T10:00:00.000Z",
      readAt: null,
    },
    {
      id: "3",
      applicationIdentifier: "example",
      identifier: "contact-added",
      createdAt: "2026-11-23T10:00:00.000Z",
      readAt: "2026-11-23T11:00:00.000Z",
    },
  ],
});

const setUp = async (overrides: Partial<CommunicationBellProperties> = {}) => {
  const properties: CommunicationBellProperties = {
    locale: "en",
    unread: Promise.resolve(2),
    words: { "contact-added": "An Email Was Added" },
    load: vi.fn(async () => page()),
    markRead: vi.fn(async (): Promise<ScreenAnswer> => null),
    deleteCommunication: vi.fn(async (): Promise<ScreenAnswer> => null),
    inboxHref: "/en/communications#inbox",
    ...overrides,
  };
  const view = await act(async () =>
    render(
      <ToastProvider label="Communications" dismissLabel="Dismiss">
        <CommunicationBell {...properties} />
        <p>Outside</p>
      </ToastProvider>,
    ),
  );
  return { ...properties, view };
};

const bell = () => screen.getByRole("button", { name: /^Communications/ });

test("while the count is on its way: the bell without a badge", () => {
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <CommunicationBell
        locale="en"
        unread={new Promise(() => {})}
        words={{}}
        load={vi.fn()}
        markRead={vi.fn()}
        deleteCommunication={vi.fn()}
        inboxHref="/en"
      />
    </ToastProvider>,
  );
  expect(screen.getByRole("button", { name: "Communications" })).toBeTruthy();
});

test("a badge with the unread count; opening loads the latest behind a skeleton, worded by identifier", async () => {
  let finish: (value: BellPage) => void = () => {};
  await setUp({ load: vi.fn(() => new Promise<BellPage>((resolve) => (finish = resolve))) });
  fireEvent.click(screen.getByRole("button", { name: "Communications, 2 unread" }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  // Under its heading, what Communications are.
  expect(screen.getByText("Communications", { selector: "p" }).nextElementSibling!.textContent).toBe(
    "Messages for your Account. The newest are here; Account Settings keeps them all.",
  );
  await act(async () => finish(page()));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getAllByText("An Email Was Added")).toHaveLength(2);
  expect(screen.getByText("order-shipped")).toBeTruthy();
  expect(screen.getByText("Nov 25, 2026, 10:00 AM")).toBeTruthy();
  expect(screen.getByRole("link", { name: "See All Communications" }).getAttribute("href")).toBe(
    "/en/communications#inbox",
  );
});

test("marks one read and deletes one at once, updating the badge", async () => {
  const { markRead, deleteCommunication } = await setUp();
  await act(async () => fireEvent.click(bell()));
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Mark as Read" })[0]!));
  expect(markRead).toHaveBeenCalledWith(["1"]);
  expect(screen.getByRole("button", { name: "Communications, 1 unread" })).toBeTruthy();
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[1]!));
  expect(deleteCommunication).toHaveBeenCalledWith("2");
  expect(screen.getByRole("button", { name: "Communications" })).toBeTruthy();
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[1]!));
  expect(deleteCommunication).toHaveBeenLastCalledWith("3");
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
});

test("a refusal takes the edit back and says why", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const pending = () => new Promise<ScreenAnswer>((resolve) => (finish = resolve));
  await setUp({ markRead: vi.fn(pending), deleteCommunication: vi.fn(pending) });
  await act(async () => fireEvent.click(bell()));
  fireEvent.click(screen.getAllByRole("button", { name: "Mark as Read" })[0]!);
  expect(screen.getByRole("button", { name: "Communications, 1 unread" })).toBeTruthy();
  await act(async () => finish({ reason: "authorization" }));
  expect(screen.getByRole("button", { name: "Communications, 2 unread" })).toBeTruthy();
  expect(screen.getByText("Your Access isn't allowed to do that.")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]!);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  await act(async () => finish({ reason: "authorization" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByRole("button", { name: "Communications, 2 unread" })).toBeTruthy();
});

test("Mark All as Read, then the empty inbox; Escape and a click outside close it", async () => {
  const { markRead } = await setUp();
  await act(async () => fireEvent.click(bell()));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Mark All as Read" })));
  expect(markRead).toHaveBeenCalledWith(undefined);
  expect(screen.queryByRole("button", { name: "Mark as Read" })).toBeNull();
  fireEvent.keyDown(document, { key: "a" });
  fireEvent.pointerDown(screen.getByText("Communications", { selector: "p" }));
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("list")).toBeNull();
  await act(async () => fireEvent.click(bell()));
  fireEvent.pointerDown(screen.getByText("Outside"));
  expect(screen.queryByRole("list")).toBeNull();
  cleanup();
  await setUp({ unread: Promise.resolve(0), load: vi.fn(async () => ({ unread: 0, communications: [] })) });
  await act(async () => fireEvent.click(bell()));
  expect(screen.getByRole("button", { name: "Communications" })).toBeTruthy();
  expect(screen.getByText("Nothing new.")).toBeTruthy();
  fireEvent.click(screen.getByRole("link", { name: "See All Communications" }));
  expect(screen.queryByText("Nothing new.")).toBeNull();
});

test("a closed bell ignores a load that comes late; counts over 99 are shortened", async () => {
  let finish: (value: BellPage) => void = () => {};
  await setUp({ load: vi.fn(() => new Promise<BellPage>((resolve) => (finish = resolve))) });
  fireEvent.click(bell());
  fireEvent.click(bell());
  await act(async () => finish({ unread: 120, communications: [] }));
  expect(screen.getByRole("button", { name: "Communications, 2 unread" })).toBeTruthy();
  cleanup();
  await setUp({ locale: "pt", unread: Promise.resolve(120) });
  expect(screen.getByText("99+")).toBeTruthy();
});

test("each worded by its own Application first: one bell holds the Communications of the domain's Applications", async () => {
  await setUp({
    words: { "contact-added": "An Email Was Added", "example.order-shipped": "Your Order Was Shipped" },
  });
  await act(async () => fireEvent.click(bell()));
  expect(screen.getByText("Your Order Was Shipped")).toBeTruthy();
});

// The bell is pressed while its count still streams in (a slow page): it opened, then closed by itself as the count came.
test("opened while the count is on its way, it stays open as the count comes in", async () => {
  let count: (value: number) => void = () => {};
  const unread = new Promise<number>((resolve) => (count = resolve));
  await setUp({ unread });
  expect(bell().getAttribute("aria-label")).toBe("Communications");
  await act(async () => fireEvent.click(bell()));
  expect(bell().getAttribute("aria-expanded")).toBe("true");
  await act(async () => count(2));
  expect(bell().getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("link", { name: "See All Communications" })).toBeTruthy();
  expect(bell().getAttribute("aria-label")).toBe("Communications, 2 unread");
});
