// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { NotificationInbox } from "@sharadox/account-web-library/notification-inbox";
import type { NotificationInboxProperties } from "@sharadox/account-web-library/notification-inbox/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

afterEach(cleanup);

const notifications = [
  { id: "1", identifier: "contact-added", createdAt: "2026-12-05T10:00:00.000Z", readAt: null },
  { id: "2", identifier: "order-shipped", createdAt: "2026-12-04T10:00:00.000Z", readAt: "2026-12-04T11:00:00.000Z" },
];

const inbox = (properties: Partial<NotificationInboxProperties> = {}) => (
  <ToastProvider label="Notifications" dismissLabel="Dismiss">
    <NotificationInbox
      locale="en"
      notifications={Promise.resolve(notifications)}
      words={{ "contact-added": "An Email Was Added" }}
      markRead={vi.fn(async () => null)}
      deleteNotification={vi.fn(async () => null)}
      {...properties}
    />
  </ToastProvider>
);

test("while the Notifications are on their way: a card with skeletons and its buttons disabled", () => {
  render(inbox({ notifications: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(true);
});

test("one card each, unread marked, words by identifier (the identifier itself when unknown)", async () => {
  await act(async () => render(inbox()));
  const [first, second] = screen.getAllByRole("article");
  expect(within(first!).getByText("An Email Was Added")).toBeTruthy();
  expect(within(first!).getByText("Unread")).toBeTruthy();
  expect(within(first!).getByText("5 Dec 2026, 10:00")).toBeTruthy();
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
  const deleteNotification = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  await act(async () => render(inbox({ deleteNotification, notifications: Promise.resolve([notifications[1]!]) })));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(deleteNotification).toHaveBeenCalledWith("2");
  expect(screen.getByRole("article").getAttribute("aria-busy")).toBe("true");
  await act(async () => finish({ reason: "none" }));
  expect(screen.getByRole("article").getAttribute("aria-busy")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await act(async () => finish(null));
  expect(screen.queryByRole("article")).toBeNull();
  expect(screen.getByText("No Notifications.")).toBeTruthy();
});
