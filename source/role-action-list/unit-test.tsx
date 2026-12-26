// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { RoleActionList } from "@sharadox/account-web-library/role-action-list";
import type { RoleActionListProperties } from "@sharadox/account-web-library/role-action-list/type";

afterEach(cleanup);

const list = (properties: Partial<RoleActionListProperties>) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <RoleActionList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.order": "Orders" }}
        roleIdentifier="staff"
        actions={[
          {
            id: "1",
            identifier: "order",
            ways: [
              { way: "read", requiresAuthentication: false },
              { way: "delete", requiresAuthentication: true },
            ],
          },
          { id: "2", identifier: "invoice", ways: [{ way: "create", requiresAuthentication: false }] },
        ]}
        links={[
          { actionIdentifier: "order", way: "read", effect: "permission" },
          { actionIdentifier: "invoice", way: "create", effect: "prohibition" },
        ]}
        setRoleAction={vi.fn(async () => null)}
        deleteRoleAction={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

/** Picks an option of the choice with that name. */
const pick = (name: string, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};

test("each way of each Action: Permission, Prohibition or neither; a change shows at once, and goes back if refused", async () => {
  let finish: (value: null | { reason: string }) => void = () => {};
  const setRoleAction = vi.fn(() => new Promise<null | { reason: string }>((resolve) => (finish = resolve)));
  const deleteRoleAction = vi.fn(async () => null);
  list({ setRoleAction, deleteRoleAction });
  expect(screen.getByRole("group", { name: "Permissions and Prohibitions" })).toBeTruthy();
  const value = (name: string) => screen.getByRole("combobox", { name }).textContent;
  expect(value("Orders · Read")).toBe("Permission");
  expect(value("Orders · Delete")).toBe("Neither");
  expect(value("invoice · Create")).toBe("Prohibition");
  pick("Orders · Delete", "Prohibition");
  expect(value("Orders · Delete")).toBe("Prohibition");
  expect((screen.getByRole("combobox", { name: "Orders · Delete" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("Saving…");
  expect(setRoleAction).toHaveBeenCalledWith({
    applicationId: "app",
    roleIdentifier: "staff",
    actionIdentifier: "order",
    way: "delete",
    effect: "prohibition",
  });
  await act(async () => finish({ reason: "owner" }));
  expect(value("Orders · Delete")).toBe("Neither");
  fireEvent.click(screen.getByRole("combobox", { name: "Orders · Read" }));
  await act(async () => fireEvent.click(screen.getByRole("option", { name: "Neither" })));
  expect(deleteRoleAction).toHaveBeenCalledWith({
    applicationId: "app",
    roleIdentifier: "staff",
    actionIdentifier: "order",
    way: "read",
  });
  expect(value("Orders · Read")).toBe("Neither");
  expect(screen.getByText("Saved.")).toBeTruthy();
});

test("no Actions yet", () => {
  list({ actions: [] });
  expect(screen.getByText("No Actions yet.")).toBeTruthy();
});
