// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationAuthorizationGroupList } from "@sharadox/account-web-library/application-authorization-group-list";
import type { ApplicationAuthorizationGroupListProperties } from "@sharadox/account-web-library/application-authorization-group-list/type";

afterEach(cleanup);

const list = (properties: Partial<ApplicationAuthorizationGroupListProperties> = {}) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationAuthorizationGroupList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.staff": "Staff" }}
        actions={[{ id: "1", identifier: "order-read", requiresAuthentication: false }]}
        authorizationGroups={[
          { id: "g0", identifier: "index", actionIdentifiers: ["order-read"], members: [] },
          {
            id: "g1",
            identifier: "staff",
            actionIdentifiers: [],
            members: [{ accountId: "a", name: "Ana", identifier: "ana" }],
          },
        ]}
        createAuthorizationGroup={vi.fn(async () => null)}
        deleteAuthorizationGroup={vi.fn(async () => null)}
        grantAction={vi.fn(async () => null)}
        revokeAction={vi.fn(async () => null)}
        addMember={vi.fn(async () => null)}
        removeMember={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

test("the Index group (every Account, never deleted, no members) and the others, with their Actions and members", () => {
  list();
  const items = screen.getAllByRole("listitem").filter((item) => item.querySelector("fieldset"));
  expect(items).toHaveLength(2);
  const index = items[0]!;
  expect(within(index).getByText("Index Authorization Group: every Account")).toBeTruthy();
  expect(within(index).queryByRole("button", { name: /Delete/ })).toBeNull();
  expect((within(index).getByRole("checkbox", { name: "order-read" }) as HTMLInputElement).checked).toBe(true);
  expect(within(index).queryByRole("heading", { name: "Members" })).toBeNull();
  const staff = items[1]!;
  expect(within(staff).getByText("Staff")).toBeTruthy();
  expect(within(staff).getByRole("heading", { name: "Members" })).toBeTruthy();
  expect(within(staff).getByText("Ana")).toBeTruthy();
});

test("a new group shows at once (its Actions and members once created); deleting one", async () => {
  let finish: (value: null) => void = () => {};
  const createAuthorizationGroup = vi.fn(() => new Promise<null>((resolve) => (finish = resolve)));
  const deleteAuthorizationGroup = vi.fn(async () => null);
  list({ createAuthorizationGroup, deleteAuthorizationGroup });
  fireEvent.click(screen.getByRole("button", { name: "Add Authorization Group" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "index" } });
  expect(screen.getByRole("alert").textContent).toBe("That identifier is taken (capitals don't count). Try another.");
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "x".repeat(101) } });
  expect(screen.getByRole("alert").textContent).toBe(
    "An identifier is 1 to 100 characters, without spaces at either end.",
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "INDEX" } });
  expect(screen.getByRole("alert").textContent).toBe("That identifier is taken (capitals don't count). Try another.");
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "managers" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(createAuthorizationGroup).toHaveBeenCalledWith({ applicationId: "app", identifier: "managers" });
  const pending = screen.getByText("managers").closest("li")!;
  expect(within(pending).queryByRole("group")).toBeNull();
  await act(async () => finish(null));
  expect(within(screen.getByText("managers").closest("li")!).getByRole("group")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete Staff" })));
  expect(deleteAuthorizationGroup).toHaveBeenCalledWith({ applicationId: "app", identifier: "staff" });
  expect(screen.queryByText("Staff")).toBeNull();
});
