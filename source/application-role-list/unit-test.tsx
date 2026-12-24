// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationRoleList } from "@sharadox/account-web-library/application-role-list";
import type { ApplicationRoleListProperties } from "@sharadox/account-web-library/application-role-list/type";

afterEach(cleanup);

const list = (properties: Partial<ApplicationRoleListProperties> = {}) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationRoleList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.staff": "Staff" }}
        actions={[{ id: "1", identifier: "order", ways: [{ way: "read", requiresAuthentication: false }] }]}
        roles={[
          {
            id: "g0",
            identifier: "index",
            actions: [{ actionIdentifier: "order", way: "read", effect: "permission" }],
            members: { items: [], nextCursor: null },
          },
          {
            id: "g1",
            identifier: "staff",
            actions: [],
            members: { items: [{ accountId: "a", name: "Ana", identifier: "ana" }], nextCursor: null },
          },
        ]}
        createRole={vi.fn(async () => null)}
        deleteRole={vi.fn(async () => null)}
        setRoleAction={vi.fn(async () => null)}
        deleteRoleAction={vi.fn(async () => null)}
        addAccountRole={vi.fn(async () => null)}
        removeAccountRole={vi.fn(async () => null)}
        readRoleMemberPage={vi.fn()}
        {...properties}
      />
    </ToastProvider>,
  );

test("the Index Role (every Account, never deleted, no accounts listed) and the others, with their ways and accounts", () => {
  list();
  const items = screen.getAllByRole("listitem").filter((item) => item.querySelector("fieldset"));
  expect(items).toHaveLength(2);
  const index = items[0]!;
  expect(within(index).getByText("Index Role: every Account")).toBeTruthy();
  expect(within(index).queryByRole("button", { name: /Delete/ })).toBeNull();
  expect(within(index).getByRole("combobox", { name: "order · Read" }).textContent).toBe("Permission");
  expect(within(index).queryByRole("heading", { name: "Accounts Given It" })).toBeNull();
  const staff = items[1]!;
  expect(within(staff).getByText("Staff")).toBeTruthy();
  expect(within(staff).getByRole("combobox", { name: "order · Read" }).textContent).toBe("Neither");
  expect(within(staff).getByRole("heading", { name: "Accounts Given It" })).toBeTruthy();
  expect(within(staff).getByText("Ana")).toBeTruthy();
});

test("a new Role shows at once (its ways and accounts once created); deleting one", async () => {
  let finish: (value: null) => void = () => {};
  const createRole = vi.fn(() => new Promise<null>((resolve) => (finish = resolve)));
  const deleteRole = vi.fn(async () => null);
  list({ createRole, deleteRole });
  fireEvent.click(screen.getByRole("button", { name: "Add Role" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "index" } });
  // One already listed: the server decides, once sent.
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "x".repeat(101) } });
  expect(screen.getByRole("alert").textContent).toBe(
    "An identifier is 1 to 100 characters, without spaces at either end.",
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "INDEX" } });
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "managers" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(createRole).toHaveBeenCalledWith({ applicationId: "app", identifier: "managers" });
  const pending = screen.getByText("managers").closest("li")!;
  expect(within(pending).queryByRole("group")).toBeNull();
  await act(async () => finish(null));
  expect(within(screen.getByText("managers").closest("li")!).getByRole("group")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete Staff" })));
  expect(deleteRole).toHaveBeenCalledWith({ applicationId: "app", identifier: "staff" });
  expect(screen.queryByText("Staff")).toBeNull();
});

test("a paged list of Roles ends with its mark, and a skeleton while the next page is on its way", () => {
  list({ more: { loading: true, sentinel: <span data-testid="mark" /> } });
  expect(screen.getByTestId("mark")).toBeTruthy();
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
});

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("a Role identifier already listed still asks the server: its refusal shows on the field and as a notification", async () => {
  const createRole = vi.fn(async () => ({ reason: "defined-identifier-taken" }));
  list({ createRole });
  fireEvent.click(screen.getByRole("button", { name: "Add Role" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "Staff" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(createRole).toHaveBeenCalledWith({ applicationId: "app", identifier: "Staff" });
  expectRefusedOn(
    screen.getByRole("textbox", { name: "Identifier" }),
    "That identifier is taken (capitals don't count). Try another.",
  );
  expect(screen.getAllByText("Staff")).toHaveLength(1);
});
