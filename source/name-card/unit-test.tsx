// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { NameCard } from "@sharadox/account-web-library/name-card";
import type { NameCardProperties } from "@sharadox/account-web-library/name-card/type";

afterEach(cleanup);

const card = (properties: Partial<NameCardProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <NameCard locale="en" name={Promise.resolve("Ana")} changeName={vi.fn(async () => null)} {...properties} />
  </ToastProvider>
);

test("while the Name is on its way: the card, its label and a disabled Edit at once, a skeleton for the value", () => {
  render(card({ name: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { name: "Name" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("the Name read-only; Edit, Save shows the new one at once; a refusal brings the form back with its reason", async () => {
  const changeName = vi.fn(async (name: string) => (name === "" ? { reason: "name" } : null));
  await act(async () => render(card({ changeName })));
  expect(screen.getByText("Ana")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Bea" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expect(changeName).toHaveBeenCalledWith("Bea");
  expect(screen.getByText("Bea")).toBeTruthy();
  expect(screen.getByText("Saved.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expect(within(screen.getByRole("textbox", { name: "Name" }).closest("form")!).getByRole("alert").textContent).toBe(
    "A name has 1 to 50 characters.",
  );
});

test("when a Role prohibits changing the Name, Edit is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(card({}), ["account-name", "write"])));
  expect(isProhibited(screen.getByRole("button", { name: "Edit" }))).toBe(true);
});

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("a refused Name shows once, on its field, and as a notification", async () => {
  await act(async () => render(card({ changeName: vi.fn(async () => ({ reason: "name" })) })));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expectRefusedOn(screen.getByRole("textbox", { name: "Name" }), "A name has 1 to 50 characters.");
});
