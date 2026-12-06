// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { AccessCreationPanel } from "@sharadox/account-web-library/access-creation-panel";
import type { AccessCreationPanelProperties } from "@sharadox/account-web-library/access-creation-panel/type";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const actions = [
  { applicationIdentifier: "shop", actionIdentifier: "order-refund" },
  { applicationIdentifier: "shop", actionIdentifier: "order-read" },
  { applicationIdentifier: "account", actionIdentifier: "account-read" },
];

const panel = (properties: Partial<AccessCreationPanelProperties> = {}) => (
  <ToastProvider label="Notifications" dismissLabel="Dismiss">
    <AccessCreationPanel
      locale="en"
      actions={Promise.resolve(actions)}
      words={{ shop: "Shop", "shop.order-refund": "Refund an Order", account: "Account" }}
      createAccess={vi.fn(async () => ({ status: "created" as const, token: "secret-token" }))}
      {...properties}
    />
  </ToastProvider>
);

test("while the Actions are on their way: the card and a disabled Create Access", () => {
  render(panel({ actions: new Promise(() => {}) }));
  expect(screen.getByText(/An Access for a program or an agent/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Create Access" }) as HTMLButtonElement).disabled).toBe(true);
});

test("no specific Actions and no expiration: the token shown once, with a copy button, until closed", async () => {
  const createAccess = vi.fn(async () => ({ status: "created" as const, token: "secret-token" }));
  await act(async () => render(panel({ createAccess })));
  fireEvent.click(screen.getByRole("button", { name: "Create Access" }));
  const shop = screen.getByRole("group", { name: "Shop" });
  expect(within(shop).getByRole("checkbox", { name: "Refund an Order" })).toBeTruthy();
  expect(within(shop).getByRole("checkbox", { name: "order-read" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Expiration" }).textContent).toContain("No Expiration");
  expect(screen.queryByLabelText("Date and Time")).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(createAccess).toHaveBeenCalledWith({ actions: [], expiresAt: null });
  expect(screen.getByText("secret-token")).toBeTruthy();
  expect(screen.getByText(/shown only once/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
  expect(screen.getByText("Created.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText("secret-token")).toBeNull();
  expect(screen.getByRole("button", { name: "Create Access" })).toBeTruthy();
});

test("specific Actions and a date: sent as ISO; a past date is refused here; a refusal keeps the form; Cancel", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-06T10:00:00.000Z"), toFake: ["Date"] });
  const createAccess = vi.fn(async () => ({ reason: "authorization" }) as const);
  await act(async () => render(panel({ createAccess })));
  fireEvent.click(screen.getByRole("button", { name: "Create Access" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Refund an Order" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "account-read" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Expiration" }));
  fireEvent.click(screen.getByRole("option", { name: "On a Date and Time" }));
  const date = screen.getByLabelText("Date and Time");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(screen.getByRole("alert").textContent).toBe("Choose a moment in the future.");
  fireEvent.change(date, { target: { value: "2026-01-01T10:00" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(createAccess).not.toHaveBeenCalled();
  fireEvent.change(date, { target: { value: "2027-01-01T10:00" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(createAccess).toHaveBeenCalledWith({
    actions: [
      { applicationIdentifier: "shop", actionIdentifier: "order-refund" },
      { applicationIdentifier: "account", actionIdentifier: "account-read" },
    ],
    expiresAt: new Date("2027-01-01T10:00").toISOString(),
  });
  expect(screen.getByRole("alert").textContent).toBe("Your Access isn't allowed to do that.");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("checkbox")).toBeNull();
});
