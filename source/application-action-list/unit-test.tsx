// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationActionList } from "@sharadox/account-web-library/application-action-list";
import type { ApplicationActionListProperties } from "@sharadox/account-web-library/application-action-list/type";

afterEach(cleanup);

const list = (properties: Partial<ApplicationActionListProperties>) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationActionList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{ "shop.order-refund": "Refund an Order" }}
        actions={[
          {
            id: "1",
            identifier: "order-refund",
            ways: [
              { way: "read", requiresAuthentication: false },
              { way: "delete", requiresAuthentication: true },
            ],
          },
        ]}
        defineAction={vi.fn(async () => null)}
        deleteAction={vi.fn(async () => null)}
        {...properties}
      />
    </ToastProvider>,
  );

test("each Action in the Application's words; a new one shows at once, a refused one goes back", async () => {
  const defineAction = vi.fn(async ({ identifier }: { identifier: string }) =>
    identifier === "taken" ? { reason: "defined-identifier-taken" } : null,
  );
  list({ defineAction });
  expect(screen.getByText("Refund an Order")).toBeTruthy();
  expect(screen.getByText("order-refund · Read, Delete (Requires Authentication)")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "x".repeat(101) } });
  expect(screen.getByRole("alert").textContent).toBe(
    "An identifier is 1 to 100 characters, without spaces at either end.",
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "order-read" } });
  expect(screen.getByRole("group", { name: "Ways" })).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Read" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Delete" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Delete · Requires Authentication" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(defineAction).toHaveBeenCalledWith({
    applicationId: "app",
    identifier: "order-read",
    ways: { read: { requiresAuthentication: false }, delete: { requiresAuthentication: true } },
  });
  expect(screen.getByText("Added.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Delete order-read" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "taken" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  // No way chosen: write.
  expect(defineAction).toHaveBeenLastCalledWith({
    applicationId: "app",
    identifier: "taken",
    ways: { write: { requiresAuthentication: false } },
  });
  // Refused: a notification, and the form back as typed with it on the field.
  expect(screen.getAllByText("That identifier is taken (capitals don't count). Try another.")).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "Delete taken" })).toBeNull();
});

test("deleting an Action", async () => {
  const deleteAction = vi.fn(async () => null);
  list({
    deleteAction,
    actions: [{ id: "1", identifier: "order-read", ways: [{ way: "write", requiresAuthentication: false }] }],
  });
  expect(screen.getByText("order-read · Write", { selector: "span:not([class*=name])" })).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete order-read" })));
  expect(deleteAction).toHaveBeenCalledWith({ applicationId: "app", identifier: "order-read" });
  expect(screen.getByText("No Actions yet.")).toBeTruthy();
});

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("an Action already listed is refused on the field and as a notification, never defined again over it", async () => {
  const defineAction = vi.fn(async () => null);
  list({ defineAction });
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "ORDER-REFUND" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(defineAction).not.toHaveBeenCalled();
  expectRefusedOn(
    screen.getByRole("textbox", { name: "Identifier" }),
    "That identifier is taken (capitals don't count). Try another.",
  );
});

test("an Action the server refuses brings the form back as typed, the refusal on the field", async () => {
  const defineAction = vi.fn(async () => ({ reason: "defined-identifier-invalid" }));
  list({ defineAction });
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "order-read" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expectRefusedOn(
    screen.getByRole("textbox", { name: "Identifier" }),
    "An identifier is 1 to 100 characters, without spaces at either end.",
  );
});
