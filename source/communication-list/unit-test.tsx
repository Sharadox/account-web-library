// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { CommunicationList } from "@sharadox/account-web-library/communication-list";
import type { CommunicationListProperties } from "@sharadox/account-web-library/communication-list/type";

afterEach(cleanup);

const contacts = (work: boolean) => [
  { contactId: "home", address: "ana@example.com", enabled: true },
  { contactId: "work", address: "ana@work.example", enabled: work },
];
const communications = [
  { identifier: "authentication-code", required: true, application: null, contacts: contacts(true) },
  { identifier: "inactivity-warning", required: false, application: true, contacts: contacts(false) },
  { identifier: "order-shipped", required: false, application: false, contacts: null },
];

const list = (properties: Partial<CommunicationListProperties> = {}) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <CommunicationList
      locale="en"
      communications={Promise.resolve(communications)}
      words={{ "authentication-code": "Authentication Codes", "inactivity-warning": "Inactivity Warnings" }}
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

test("a switch per type and per Email for each Communication; the required ones locked on", async () => {
  await act(async () => render(list()));
  const codes = screen.getByRole("group", { name: "Authentication Codes" });
  expect(within(codes).queryByRole("switch", { name: "In This Application" })).toBeNull();
  for (const name of ["ana@example.com", "ana@work.example"]) {
    const locked = within(codes).getByRole("switch", { name }) as HTMLButtonElement;
    expect(locked.disabled).toBe(true);
    expect(locked.getAttribute("aria-checked")).toBe("true");
  }
  expect(screen.getAllByText("Always on.")).toHaveLength(1);
  const warnings = screen.getByRole("group", { name: "Inactivity Warnings" });
  expect(within(warnings).getByRole("switch", { name: "In This Application" }).getAttribute("aria-checked")).toBe(
    "true",
  );
  expect(within(warnings).getByRole("switch", { name: "ana@work.example" }).getAttribute("aria-checked")).toBe("false");
  const order = screen.getByRole("group", { name: "order-shipped" });
  expect(within(order).getAllByRole("switch")).toHaveLength(1);
});

test("flipping one shows at once and saves for its type or Email; a refusal flips it back and says why", async () => {
  const setCommunication = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ reason: "required" });
  await act(async () => render(list({ setCommunication })));
  const warnings = screen.getByRole("group", { name: "Inactivity Warnings" });
  const work = within(warnings).getByRole("switch", { name: "ana@work.example" });
  await act(async () => fireEvent.click(work));
  expect(setCommunication).toHaveBeenCalledWith({
    identifier: "inactivity-warning",
    type: "contact",
    contactId: "work",
    enabled: true,
  });
  expect(work.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("Saved.")).toBeTruthy();
  const inApplication = within(warnings).getByRole("switch", { name: "In This Application" });
  await act(async () => fireEvent.click(inApplication));
  expect(setCommunication).toHaveBeenLastCalledWith({
    identifier: "inactivity-warning",
    type: "application",
    enabled: false,
  });
  expect(inApplication.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("This Communication can't be turned off.")).toBeTruthy();
});

test("when a Role prohibits changing Communication settings, every switch is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(list(), ["communication-setting", "write"])));
  const switches = screen.getAllByRole("switch");
  expect(switches.length).toBeGreaterThan(0);
  for (const control of switches) expect(isProhibited(control)).toBe(true);
});
