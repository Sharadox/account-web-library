// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ApplicationAddressList } from "@sharadox/account-web-library/application-address-list";

afterEach(cleanup);

test("the return addresses, checked as typed; added and removed at once", async () => {
  const addReturnAddress = vi.fn(async () => null);
  const removeReturnAddress = vi.fn(async () => null);
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationAddressList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        returnAddresses={["https://shop.example.com/back"]}
        addReturnAddress={addReturnAddress}
        removeReturnAddress={removeReturnAddress}
      />
    </ToastProvider>,
  );
  expect(screen.getByRole("heading", { name: "Return Addresses" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Return Address" }));
  const field = screen.getByRole("textbox", { name: "Return Address" });
  fireEvent.change(field, { target: { value: "http://shop.example.com/back" } });
  expect(screen.getByRole("alert").textContent).toBe("A return address is a full https address.");
  fireEvent.change(field, { target: { value: "http://localhost:3000/back" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(addReturnAddress).toHaveBeenCalledWith({ applicationId: "app", address: "http://localhost:3000/back" });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete https://shop.example.com/back" })));
  expect(removeReturnAddress).toHaveBeenCalledWith({ applicationId: "app", address: "https://shop.example.com/back" });
  expect(screen.queryByText("https://shop.example.com/back")).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete http://localhost:3000/back" })));
  expect(screen.getByText("No Return Addresses yet.")).toBeTruthy();
});

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("a return address already listed is refused on the field and as a notification", async () => {
  const addReturnAddress = vi.fn(async () => null);
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationAddressList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        returnAddresses={["https://shop.example.com/back"]}
        addReturnAddress={addReturnAddress}
        removeReturnAddress={vi.fn(async () => null)}
      />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add Return Address" }));
  const field = screen.getByRole("textbox", { name: "Return Address" });
  fireEvent.change(field, { target: { value: "https://shop.example.com/back" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expect(addReturnAddress).not.toHaveBeenCalled();
  expectRefusedOn(field, "That's already on the list.");
});

test("a return address the server refuses brings the form back as typed, the refusal on the field", async () => {
  const addReturnAddress = vi.fn(async () => ({ reason: "address-invalid" }));
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <ApplicationAddressList
        locale="en"
        application={{ id: "app", identifier: "shop" }}
        words={{}}
        returnAddresses={[]}
        addReturnAddress={addReturnAddress}
        removeReturnAddress={vi.fn(async () => null)}
      />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add Return Address" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Return Address" }), {
    target: { value: "https://shop.example.com/other" },
  });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add" })));
  expectRefusedOn(screen.getByRole("textbox", { name: "Return Address" }), "A return address is a full https address.");
});
