// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AuthorizationScreen } from "@sharadox/account-web-library/authorization-screen";
import type { AuthorizationScreenProperties } from "@sharadox/account-web-library/authorization-screen/type";

afterEach(cleanup);

const assign = vi.fn();
Object.defineProperty(window, "location", { value: { ...window.location, assign }, configurable: true });

const request = {
  applicationIdentifier: "shop",
  returnHost: "shop.example.com",
  account: { name: "Ana Silva", identifier: "ana", avatarUrl: null },
};

const screenWith = (properties: Partial<AuthorizationScreenProperties>) => (
  <AuthorizationScreen
    locale="en"
    request={Promise.resolve(request)}
    words={{ shop: "The Shop" }}
    proceed={vi.fn(async () => ({ status: "leave" as const, address: "https://shop.example.com/back?code=1" }))}
    cancel={vi.fn(async () => ({ status: "leave" as const, address: "https://shop.example.com/back?error=1" }))}
    addAccountHref="/en/account/authentication"
    {...properties}
  />
);

test("while the request is on its way: the screen with skeletons, Continue and Cancel disabled", () => {
  render(screenWith({ request: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign In with an Application");
  expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
});

test("which account, what Application, where it goes back; Continue leaves for the Application", async () => {
  const proceed = vi.fn(async () => ({ status: "leave" as const, address: "https://shop.example.com/back?code=1" }));
  await act(async () => render(screenWith({ proceed })));
  expect(screen.getByText("Ana Silva")).toBeTruthy();
  expect(screen.getByText("@ana")).toBeTruthy();
  expect(screen.getByText("The Shop")).toBeTruthy();
  expect(screen.getByText("shop.example.com")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Use Another Account" }).getAttribute("href")).toBe(
    "/en/account/authentication",
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continue" })));
  expect(proceed).toHaveBeenCalledOnce();
  expect(assign).toHaveBeenCalledWith("https://shop.example.com/back?code=1");
  // The loader stays until the page goes.
  expect(screen.getByRole("button", { name: "One moment…" }).getAttribute("aria-busy")).toBe("true");
});

test("Cancel leaves too; a refusal or a failure is said, and the buttons come back", async () => {
  const cancel = vi
    .fn()
    .mockResolvedValueOnce({ reason: "ticket" })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ status: "leave", address: "https://shop.example.com/back?error=1" });
  await act(async () => render(screenWith({ cancel, words: {} })));
  expect(screen.getByText("shop")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
  expect(screen.getByRole("alert").textContent).toBe("That took too long. Please start again.");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
  expect(screen.getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
  expect(assign).toHaveBeenCalledWith("https://shop.example.com/back?error=1");
});
