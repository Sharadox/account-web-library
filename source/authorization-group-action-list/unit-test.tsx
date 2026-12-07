// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { AuthorizationGroupActionList } from "@sharadox/account-web-library/authorization-group-action-list";
import type { AuthorizationGroupActionListProperties } from "@sharadox/account-web-library/authorization-group-action-list/type";

afterEach(cleanup);

const list = (properties: Partial<AuthorizationGroupActionListProperties>) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <AuthorizationGroupActionList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.order-refund": "Refund an Order" }}
        groupIdentifier="staff"
        actions={[
          { id: "1", identifier: "order-refund", requiresAuthentication: true },
          { id: "2", identifier: "order-read", requiresAuthentication: false },
        ]}
        grantedActionKeys={["order-read"]}
        grantAction={vi.fn(async () => null)}
        revokeAction={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

test("each Action as a checkbox, checked when the group grants it; checking one shows at once, and goes back if refused", async () => {
  let finish: (value: null | { reason: string }) => void = () => {};
  const grantAction = vi.fn(() => new Promise<null | { reason: string }>((resolve) => (finish = resolve)));
  const revokeAction = vi.fn(async () => null);
  list({ grantAction, revokeAction });
  expect(screen.getByRole("group", { name: "Actions It Grants" })).toBeTruthy();
  const refund = screen.getByRole("checkbox", { name: "Refund an Order" }) as HTMLInputElement;
  const read = screen.getByRole("checkbox", { name: "order-read" }) as HTMLInputElement;
  expect(refund.checked).toBe(false);
  expect(read.checked).toBe(true);
  fireEvent.click(refund);
  expect(refund.checked).toBe(true);
  expect(refund.disabled).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("Saving…");
  expect(grantAction).toHaveBeenCalledWith({
    applicationId: "app",
    groupIdentifier: "staff",
    actionIdentifier: "order-refund",
  });
  await act(async () => finish({ reason: "owner" }));
  expect(refund.checked).toBe(false);
  await act(async () => fireEvent.click(read));
  expect(revokeAction).toHaveBeenCalledWith({
    applicationId: "app",
    groupIdentifier: "staff",
    actionIdentifier: "order-read",
  });
  expect(read.checked).toBe(false);
  expect(screen.getByText("Saved.")).toBeTruthy();
});

test("no Actions to grant yet", () => {
  list({ actions: [] });
  expect(screen.getByText("No Actions yet.")).toBeTruthy();
});
