// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationActionList } from "@sharadox/account-web-library/application-action-list";
import type { ApplicationActionListProperties } from "@sharadox/account-web-library/application-action-list/type";

afterEach(cleanup);

const list = (properties: Partial<ApplicationActionListProperties>) =>
  render(
    <ToastProvider label="Notifications" dismissLabel="Dismiss">
      <ApplicationActionList
        locale="en"
        application={{ id: "app", key: "shop" }}
        words={{ "shop.order-refund": "Refund an Order" }}
        actions={[{ id: "1", key: "order-refund", requiresAuthentication: true }]}
        defineAction={vi.fn(async () => null)}
        deleteAction={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

test("each Action in the Application's words; a new one shows at once, a refused one goes back", async () => {
  const defineAction = vi.fn(async ({ key }: { key: string }) => (key === "taken" ? { reason: "key-taken" } : null));
  list({ defineAction });
  expect(screen.getByText("Refund an Order")).toBeTruthy();
  expect(screen.getByText("order-refund · Requires Authentication")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Key" }), { target: { value: "Order Read" } });
  expect(screen.getByRole("alert").textContent).toBe("A key is lowercase words joined by -, such as order-refund.");
  fireEvent.change(screen.getByRole("textbox", { name: "Key" }), { target: { value: "order-read" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Requires Authentication" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(defineAction).toHaveBeenCalledWith({ applicationId: "app", key: "order-read", requiresAuthentication: true });
  expect(screen.getByText("Added.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Delete order-read" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Key" }), { target: { value: "taken" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(defineAction).toHaveBeenLastCalledWith({ applicationId: "app", key: "taken", requiresAuthentication: false });
  expect(screen.getByText("That key is taken. Try another.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete taken" })).toBeNull();
});

test("deleting an Action", async () => {
  const deleteAction = vi.fn(async () => null);
  list({ deleteAction, actions: [{ id: "1", key: "order-read", requiresAuthentication: false }] });
  expect(screen.getByText("order-read", { selector: "span:not([class*=name])" })).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete order-read" })));
  expect(deleteAction).toHaveBeenCalledWith({ applicationId: "app", key: "order-read" });
  expect(screen.getByText("No Actions yet.")).toBeTruthy();
});
