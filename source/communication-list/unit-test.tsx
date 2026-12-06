// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { CommunicationList } from "@sharadox/account-web-library/communication-list";
import type { CommunicationListProperties } from "@sharadox/account-web-library/communication-list/type";

afterEach(cleanup);

const communications = [
  { identifier: "authentication-code", required: true, enabled: true },
  { identifier: "contact-added", required: true, enabled: true },
  { identifier: "inactivity-warning", required: false, enabled: true },
  { identifier: "order-shipped", required: false, enabled: false },
];

const list = (properties: Partial<CommunicationListProperties> = {}) => (
  <ToastProvider label="Notifications" dismissLabel="Dismiss">
    <CommunicationList
      locale="en"
      communications={Promise.resolve(communications)}
      words={{
        "authentication-code": "Authentication Codes",
        "contact-added": "An Email Was Added",
        "inactivity-warning": "Inactivity Warnings",
      }}
      setCommunication={vi.fn(async () => null)}
      {...properties}
    />
  </ToastProvider>
);

test("while the Communications are on their way: a card with a disabled switch and a skeleton", () => {
  render(list({ communications: new Promise(() => {}) }));
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
  expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
});

test("a switch per Communication; the required ones locked on", async () => {
  await act(async () => render(list()));
  for (const name of ["Authentication Codes", "An Email Was Added"]) {
    const locked = screen.getByRole("switch", { name }) as HTMLButtonElement;
    expect(locked.disabled).toBe(true);
    expect(locked.getAttribute("aria-checked")).toBe("true");
  }
  expect(screen.getAllByText("Always on.")).toHaveLength(2);
  expect((screen.getByRole("switch", { name: "Inactivity Warnings" }) as HTMLButtonElement).disabled).toBe(false);
  expect(screen.getByRole("switch", { name: "order-shipped" }).getAttribute("aria-checked")).toBe("false");
});

test("flipping one shows at once and saves; a refusal flips it back and says why", async () => {
  const setCommunication = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ reason: "required" });
  await act(async () => render(list({ setCommunication })));
  const contact = screen.getByRole("switch", { name: "Inactivity Warnings" });
  await act(async () => fireEvent.click(contact));
  expect(setCommunication).toHaveBeenCalledWith({ identifier: "inactivity-warning", enabled: false });
  expect(contact.getAttribute("aria-checked")).toBe("false");
  expect(screen.getByText("Saved.")).toBeTruthy();
  const order = screen.getByRole("switch", { name: "order-shipped" });
  await act(async () => fireEvent.click(order));
  expect(order.getAttribute("aria-checked")).toBe("false");
  expect(screen.getByText("This Communication can't be turned off.")).toBeTruthy();
});
