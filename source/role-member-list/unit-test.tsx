// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { RoleMemberList } from "@sharadox/account-web-library/role-member-list";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the accounts given the Role; one given it by Identifier shows at once, and can have it taken away once the page knows it", async () => {
  const addAccountRole = vi.fn(async () => null);
  const removeAccountRole = vi.fn(async () => null);
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <RoleMemberList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        roleIdentifier="staff"
        members={{ items: [{ accountId: "a", name: "Ana Silva", identifier: "Ana" }], nextCursor: null }}
        addAccountRole={addAccountRole}
        removeAccountRole={removeAccountRole}
      />
    </ToastProvider>,
  );
  expect(screen.getByRole("heading", { name: "Accounts Given It" })).toBeTruthy();
  expect(screen.getByText("Ana Silva")).toBeTruthy();
  expect(screen.getByText("@Ana")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Give to an Account" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "not valid!" } });
  expect(screen.getByRole("alert").textContent).toBe("Use letters and digits, with - _ or . between them, up to 50.");
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "@Bea" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(addAccountRole).toHaveBeenCalledWith({ applicationId: "app", roleIdentifier: "staff", identifier: "Bea" });
  expect(screen.getByText("@Bea")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete @Bea" })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete Ana Silva" })));
  expect(removeAccountRole).toHaveBeenCalledWith({ applicationId: "app", roleIdentifier: "staff", accountId: "a" });
  expect(screen.queryByText("Ana Silva")).toBeNull();
});

test("the accounts come a page at a time as the list's end scrolls near", async () => {
  const scroll = stubScroll();
  const readRoleMemberPage = vi.fn(async () => ({
    items: [{ accountId: "b", name: "Bea", identifier: "bea" }],
    nextCursor: null,
  }));
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <RoleMemberList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        roleIdentifier="staff"
        members={{ items: [{ accountId: "a", name: "Ana", identifier: "ana" }], nextCursor: "2" }}
        readRoleMemberPage={readRoleMemberPage}
        addAccountRole={vi.fn(async () => null)}
        removeAccountRole={vi.fn(async () => null)}
      />
    </ToastProvider>,
  );
  await act(async () => scroll.reveal());
  expect(readRoleMemberPage).toHaveBeenCalledWith({ applicationId: "app", roleIdentifier: "staff", cursor: "2" });
  expect(screen.getByText("Bea")).toBeTruthy();
});
