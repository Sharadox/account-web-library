// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { CommunicationList } from "@sharadox/account-web-library/communication-list";
import type { CommunicationListProperties } from "@sharadox/account-web-library/communication-list/type";

afterEach(cleanup);

const communications = [
  { identifier: "authentication-code", enabled: true },
  { identifier: "contact-added", enabled: true },
  { identifier: "order-shipped", enabled: false },
];

const list = (properties: Partial<CommunicationListProperties> = {}) => (
  <ToastProvider label="Notifications" dismissLabel="Dismiss">
    <CommunicationList
      locale="en"
      communications={Promise.resolve(communications)}
      words={{ "authentication-code": "Authentication Codes", "contact-added": "An Email Was Added" }}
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

test("a switch per Communication; Authentication Codes locked on", async () => {
  await act(async () => render(list()));
  const locked = screen.getByRole("switch", { name: "Authentication Codes" }) as HTMLButtonElement;
  expect(locked.disabled).toBe(true);
  expect(locked.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("Always on.")).toBeTruthy();
  expect(screen.getByRole("switch", { name: "An Email Was Added" }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("switch", { name: "order-shipped" }).getAttribute("aria-checked")).toBe("false");
});

test("flipping one shows at once and saves; a refusal flips it back and says why", async () => {
  const setCommunication = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ reason: "required" });
  await act(async () => render(list({ setCommunication })));
  const contact = screen.getByRole("switch", { name: "An Email Was Added" });
  await act(async () => fireEvent.click(contact));
  expect(setCommunication).toHaveBeenCalledWith({ identifier: "contact-added", enabled: false });
  expect(contact.getAttribute("aria-checked")).toBe("false");
  expect(screen.getByText("Saved.")).toBeTruthy();
  const order = screen.getByRole("switch", { name: "order-shipped" });
  await act(async () => fireEvent.click(order));
  expect(order.getAttribute("aria-checked")).toBe("false");
  expect(screen.getByText("Authentication Codes can't be turned off.")).toBeTruthy();
});
