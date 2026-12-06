// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { AuthorizationGroupMemberList } from "@sharadox/account-web-library/authorization-group-member-list";

afterEach(cleanup);

test("the group's members; one added by Identifier shows at once, and can be removed once the page knows it", async () => {
  const addMember = vi.fn(async () => null);
  const removeMember = vi.fn(async () => null);
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <AuthorizationGroupMemberList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        groupIdentifier="staff"
        members={[{ accountId: "a", name: "Ana Silva", identifier: "Ana" }]}
        addMember={addMember}
        removeMember={removeMember}
      />
    </ToastProvider>,
  );
  expect(screen.getByRole("heading", { name: "Members" })).toBeTruthy();
  expect(screen.getByText("Ana Silva")).toBeTruthy();
  expect(screen.getByText("@Ana")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Member" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "not valid!" } });
  expect(screen.getByRole("alert").textContent).toBe("Use letters and digits, with - _ or . between them, up to 50.");
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "@Bea" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(addMember).toHaveBeenCalledWith({ applicationId: "app", groupIdentifier: "staff", identifier: "Bea" });
  expect(screen.getByText("@Bea")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete @Bea" })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete Ana Silva" })));
  expect(removeMember).toHaveBeenCalledWith({ applicationId: "app", groupIdentifier: "staff", accountId: "a" });
  expect(screen.queryByText("Ana Silva")).toBeNull();
});
