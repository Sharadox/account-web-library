// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { afterEach, expect, test, vi } from "vitest";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import type { IdentifierListProperties } from "@sharadox/account-web-library/identifier-list/type";

afterEach(cleanup);

const list = (properties: Partial<IdentifierListProperties> = {}) => {
  const shown = {
    locale: "en",
    title: "Actions",
    description: "What people can do.",
    addLabel: "Add Action",
    fieldLabel: "Identifier",
    emptyLabel: "None yet.",
    items: [
      { id: "order-refund", name: "Refund an Order", detail: "Requires Authentication", pending: false },
      { id: "index", name: "Everyone", pending: false, locked: true, children: <p>Inside</p> },
      { id: "order-read", name: "See Orders", pending: true },
    ],
    onAdd: vi.fn(),
    onDelete: vi.fn(),
    ...properties,
  } as IdentifierListProperties;
  return render(<IdentifierList {...shown} />);
};

test("the items, each with Delete (unless locked) and a loader while pending; Add before any form", () => {
  const onDelete = vi.fn();
  list({ onDelete, description: "What it can do." });
  expect(screen.getByRole("heading", { name: "Actions" })).toBeTruthy();
  expect(screen.getByText("What it can do.")).toBeTruthy();
  expect(screen.getByText("Requires Authentication")).toBeTruthy();
  expect(screen.getByText("Inside")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete Everyone" })).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Working…");
  expect((screen.getByRole("button", { name: "Delete See Orders" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Delete Refund an Order" }));
  expect(onDelete).toHaveBeenCalledWith("order-refund");
  expect(screen.queryByRole("textbox")).toBeNull();
});

test("Add opens the form: the value checked as it's typed, sent when right, Cancel closes it", () => {
  const onAdd = vi.fn();
  list({
    onAdd,
    items: [],
    validate: (value) => (value.includes(" ") ? "No spaces." : null),
    extraFields: <input name="extra" aria-label="Extra" defaultValue="yes" />,
  });
  expect(screen.getByText("None yet.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  const field = screen.getByRole("textbox", { name: "Identifier" });
  fireEvent.change(field, { target: { value: "bad identifier" } });
  expect(screen.getByRole("alert").textContent).toBe("No spaces.");
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(onAdd).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: " order-refund " } });
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(onAdd).toHaveBeenCalledWith("order-refund", expect.any(FormData));
  expect(onAdd.mock.calls[0]![1].get("extra")).toBe("yes");
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("textbox")).toBeNull();
  // Without a check, anything but nothing is sent; Escape closes too.
  cleanup();
  list({ onAdd, items: [], fieldTip: "A full address.", fieldType: "url" });
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  expect(screen.getByRole("button", { name: "What's this?" })).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Identifier" }).getAttribute("type")).toBe("url");
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(onAdd).toHaveBeenCalledOnce();
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Identifier" }), { key: "a" });
  expect(screen.getByRole("textbox", { name: "Identifier" })).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Identifier" }), { key: "Escape" });
  expect(screen.queryByRole("textbox")).toBeNull();
});

test("while the items are on their way: Add disabled, a skeleton row", () => {
  list({ items: undefined });
  expect((screen.getByRole("button", { name: "Add Action" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("without a title, only the description and Add; deleting what can't be undone is confirmed in a dialog first", () => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  const onDelete = vi.fn();
  list({
    title: undefined,
    onDelete,
    confirmDelete: { title: "Delete Application", text: "Deletes everything in it." },
  });
  expect(screen.queryByRole("heading", { name: "Actions" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Delete Refund an Order" }));
  expect(screen.getByRole("heading", { name: "Delete Application" })).toBeTruthy();
  expect(screen.getByText("Deletes everything in it.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Delete Refund an Order" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete Application" }));
  expect(onDelete).toHaveBeenCalledWith("order-refund");
  fireEvent.click(screen.getByRole("button", { name: "Delete Refund an Order" }));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onDelete).toHaveBeenCalledOnce();
});

test("a paged list ends with its mark, and a skeleton row while the next page is on its way", () => {
  const { container, rerender } = list({ more: { loading: false, sentinel: <span data-testid="mark" /> } });
  expect(screen.getByTestId("mark")).toBeTruthy();
  expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  rerender(
    <IdentifierList
      locale="en"
      addLabel="Add Action"
      fieldLabel="Identifier"
      emptyLabel="None yet."
      items={[{ id: "a", name: "A", pending: false }]}
      onAdd={vi.fn()}
      onDelete={vi.fn()}
      more={{ loading: true, sentinel: null }}
    />,
  );
  expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("Add and Delete do ways of the account system's Actions: disabled up front, with why, when a Role prohibits them", async () => {
  await act(async () =>
    render(
      withProhibitions(
        <IdentifierList
          locale="en"
          title="Actions"
          description="What people can do."
          addLabel="Add Action"
          fieldLabel="Identifier"
          emptyLabel="None yet."
          items={[{ id: "order-refund", name: "Refund an Order", pending: false }]}
          addWay={{ action: "action", way: "write" }}
          deleteWay={{ action: "action", way: "delete" }}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />,
        ["action", "write"],
        ["action", "delete"],
      ),
    ),
  );
  expect(isProhibited(screen.getByRole("button", { name: "Add Action" }))).toBe(true);
  expect(isProhibited(screen.getByRole("button", { name: "Delete Refund an Order" }))).toBe(true);
});

test("Add with a value the check refuses is never silent: the refusal stays on the field and comes as a notification", () => {
  const onAdd = vi.fn();
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <IdentifierList
        locale="en"
        addLabel="Add Action"
        fieldLabel="Identifier"
        emptyLabel="None yet."
        items={[]}
        validate={() => "That identifier is taken."}
        onAdd={onAdd}
        onDelete={vi.fn()}
      />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  const field = screen.getByRole("textbox", { name: "Identifier" });
  fireEvent.change(field, { target: { value: "order" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(onAdd).not.toHaveBeenCalled();
  expect(field.getAttribute("aria-invalid")).toBe("true");
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getByRole("alert").textContent).toBe("That identifier is taken.");
});

test("a refusal from the server brings the form back as typed, the refusal on its field", async () => {
  let refuse: (words: string | null) => void = () => {};
  const onAdd = vi.fn(() => new Promise<string | null>((resolve) => (refuse = resolve)));
  list({ onAdd, items: [] });
  fireEvent.click(screen.getByRole("button", { name: "Add Action" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "order" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  // Closed at once, the item shown by the screen with its loader.
  expect(screen.queryByRole("textbox")).toBeNull();
  await act(async () => refuse("That identifier is taken."));
  const field = screen.getByRole("textbox", { name: "Identifier" }) as HTMLInputElement;
  expect(field.value).toBe("order");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByRole("alert").textContent).toBe("That identifier is taken.");
  // Typed again: the server's refusal goes, until it answers again.
  fireEvent.change(field, { target: { value: "order-2" } });
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await act(async () => refuse(null));
  expect(screen.queryByRole("textbox")).toBeNull();
});
