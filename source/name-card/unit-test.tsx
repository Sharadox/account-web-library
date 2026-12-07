// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  expect(screen.getByRole("alert").textContent).toBe("A name has 1 to 50 characters.");
});

test("when a Role prohibits changing the Name, Edit is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(card({}), ["account-name", "write"])));
  expect(isProhibited(screen.getByRole("button", { name: "Edit" }))).toBe(true);
});
