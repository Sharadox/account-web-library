// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { AccessCreatePanel } from "@sharadox/account-web-library/access-create-panel";
import type { ActionReference } from "@sharadox/account-web-library/access-create-panel/type";
import type { AccessCreatePanelProperties } from "@sharadox/account-web-library/access-create-panel/type";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const actions: ActionReference[] = [
  { applicationIdentifier: "shop", actionIdentifier: "order", way: "delete" },
  { applicationIdentifier: "shop", actionIdentifier: "order", way: "read" },
  { applicationIdentifier: "account", actionIdentifier: "account", way: "read" },
];

const panel = (properties: Partial<AccessCreatePanelProperties> = {}) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <AccessCreatePanel
      locale="en"
      actions={Promise.resolve(actions)}
      words={{ shop: "Shop", "shop.order": "Orders", account: "Account" }}
      createAccess={vi.fn(async () => ({ status: "created" as const, token: "secret-token" }))}
      {...properties}
    />
  </ToastProvider>
);

test("while the Actions are on their way: the card and a disabled Create Access", () => {
  render(panel({ actions: new Promise(() => {}) }));
  expect(screen.getByText(/An Access for a person, an artificial intelligence agent or a program/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Create Access" }) as HTMLButtonElement).disabled).toBe(true);
});

test("no specific Actions and no expiration: the token shown once, with a copy button, until closed", async () => {
  const createAccess = vi.fn(async () => ({ status: "created" as const, token: "secret-token" }));
  await act(async () => render(panel({ createAccess })));
  fireEvent.click(screen.getByRole("button", { name: "Create Access" }));
  // The type has no default; any of the three may be made.
  const type = screen.getByRole("combobox", { name: "Type" });
  expect(type.textContent).toContain("Choose a Type");
  fireEvent.click(type);
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Human",
    "Artificial Intelligence",
    "Application",
  ]);
  fireEvent.click(screen.getByRole("option", { name: "Human" }));
  expect(screen.getByRole("combobox", { name: "Application" }).textContent).toContain("Shop");
  const shop = screen.getByRole("group", { name: "Only These Actions" });
  expect(within(shop).getByRole("checkbox", { name: "Orders · Delete" })).toBeTruthy();
  expect(within(shop).getByRole("checkbox", { name: "Orders · Read" })).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: "Account · Read" })).toBeNull();
  expect(screen.getByRole("combobox", { name: "Expiration" }).textContent).toContain("No Expiration");
  expect(screen.queryByLabelText("Date and Time")).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(createAccess).toHaveBeenCalledWith({
    type: "human",
    applicationIdentifier: "shop",
    authorizations: [],
    expiresAt: null,
  });
  expect(screen.getByText("secret-token")).toBeTruthy();
  expect(screen.getByText(/shown only once/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
  expect(screen.getByText("Created.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText("secret-token")).toBeNull();
  expect(screen.getByRole("button", { name: "Create Access" })).toBeTruthy();
});

test("an Access is for one Application: choosing another shows its Actions and forgets the others", async () => {
  const createAccess = vi.fn(async () => ({ status: "created" as const, token: "secret-token" }));
  await act(async () => render(panel({ createAccess })));
  fireEvent.click(screen.getByRole("button", { name: "Create Access" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Orders · Delete" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Application" }));
  fireEvent.click(screen.getByRole("option", { name: "Account" }));
  expect(screen.queryByRole("checkbox", { name: "Orders · Delete" })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "Account · Read" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Type" }));
  fireEvent.click(screen.getByRole("option", { name: "Artificial Intelligence" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(createAccess).toHaveBeenCalledWith({
    type: "artificial-intelligence",
    applicationIdentifier: "account",
    authorizations: [{ actionIdentifier: "account", way: "read" }],
    expiresAt: null,
  });
});

test("no Application to give an Access to: Create Access stays disabled", async () => {
  await act(async () => render(panel({ actions: Promise.resolve([]) })));
  expect((screen.getByRole("button", { name: "Create Access" }) as HTMLButtonElement).disabled).toBe(true);
});

test("specific Actions and a date: sent as ISO; a past date is refused here; a refusal keeps the form; Cancel", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-06T10:00:00.000Z"), toFake: ["Date"] });
  const createAccess = vi.fn(async () => ({ reason: "authorization" }) as const);
  await act(async () => render(panel({ createAccess })));
  fireEvent.click(screen.getByRole("button", { name: "Create Access" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Orders · Delete" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Expiration" }));
  fireEvent.click(screen.getByRole("option", { name: "On a Date and Time" }));
  const date = screen.getByLabelText("Date and Time");
  // No type chosen: refused here, nothing sent.
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(screen.getByRole("alert").textContent).toBe("Choose the Access's type.");
  fireEvent.click(screen.getByRole("combobox", { name: "Type" }));
  fireEvent.click(screen.getByRole("option", { name: "Application" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(screen.getByRole("alert").textContent).toBe("Choose a moment in the future.");
  fireEvent.change(date, { target: { value: "2026-01-01T10:00" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(createAccess).not.toHaveBeenCalled();
  fireEvent.change(date, { target: { value: "2027-01-01T10:00" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
  expect(createAccess).toHaveBeenCalledWith({
    type: "application",
    applicationIdentifier: "shop",
    authorizations: [{ actionIdentifier: "order", way: "delete" }],
    expiresAt: new Date("2027-01-01T10:00").toISOString(),
  });
  expect(screen.getByRole("alert").textContent).toBe("Your Access isn't allowed to do that.");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("checkbox")).toBeNull();
});

test("when a Role prohibits creating Accesses, Create Access is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(panel(), ["access", "create"])));
  const [create] = screen.getAllByRole("button").filter((button) => button.getAttribute("aria-label") === null);
  expect(isProhibited(create!)).toBe(true);
});

test("in Portuguese: the type's label, its placeholder and its three choices", async () => {
  await act(async () => render(panel({ locale: "pt" })));
  fireEvent.click(screen.getByRole("button", { name: "Criar Acesso" }));
  const type = screen.getByRole("combobox", { name: "Tipo" });
  expect(type.textContent).toContain("Escolher um Tipo");
  fireEvent.click(type);
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Humano",
    "Inteligência Artificial",
    "Aplicação",
  ]);
});
