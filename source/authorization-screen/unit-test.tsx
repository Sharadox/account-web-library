// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AuthorizationScreen } from "@sharadox/account-web-library/authorization-screen";
import type { AuthorizationScreenProperties } from "@sharadox/account-web-library/authorization-screen/type";
import { ToastProvider } from "@sharadox/interface-web-library/toast";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
const assign = vi.fn();
beforeEach(() => void vi.spyOn(window.location, "assign").mockImplementation(assign));
afterEach(() => {
  cleanup();
  assign.mockClear();
  vi.restoreAllMocks();
});

const ana = { id: "ana", name: "Ana Silva", identifier: "ana", pictureUrl: null };
const rui = { id: "rui", name: "Rui Pires", identifier: "rui", pictureUrl: null };
const leave = { status: "leave" as const, address: "https://robot.example.com/callback?code=c" };
const setUp = (change: Partial<AuthorizationScreenProperties> = {}) => {
  const properties: AuthorizationScreenProperties = {
    locale: "en",
    mode: "consent",
    client: { name: "Robot", trusted: false, address: "robot.example.com" },
    accounts: [ana, rui],
    currentId: "ana",
    scope: [
      { key: "profile", text: null },
      { key: "email", text: null },
      { key: "offline_access", text: null },
      { key: "platform.job.read", text: "See jobs" },
    ],
    useAnotherHref: "/en/sign-in?request=ticket",
    choose: vi.fn(async () => leave),
    approve: vi.fn(async () => leave),
    deny: vi.fn(async () => leave),
    ...change,
  };
  render(
    <ToastProvider label="Notifications" dismissLabel="Dismiss">
      <AuthorizationScreen {...properties} />
    </ToastProvider>,
  );
  return properties;
};
const press = (name: string | RegExp) => act(async () => fireEvent.click(screen.getByRole("button", { name })));

test("says who asks, where they come from, for which account, and for what", () => {
  setUp();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Allow Robot to Use Your Account?");
  expect(screen.getByText("robot.example.com")).toBeTruthy();
  expect(screen.getByText("@ana")).toBeTruthy();
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "See your name and identifier",
    "See your email",
    "Keep access until you take it back",
    "See jobs",
  ]);
  expect(screen.getByText(/isn't one of our applications/)).toBeTruthy();
});

test("one of ours isn't called anyone else's, and knowing who you are isn't listed", () => {
  setUp({ client: { name: "Platform", trusted: true, address: "x" }, scope: [{ key: "openid", text: null }] });
  expect(screen.queryByText(/isn't one of our applications/)).toBeNull();
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Know which account is yours"]);
});

test("allowing goes back to the application", async () => {
  const { approve } = setUp();
  await press("Allow");
  expect(approve).toHaveBeenCalledWith("ana");
  expect(assign).toHaveBeenCalledWith(leave.address);
});

test("refusing goes back to the application too", async () => {
  const { deny } = setUp();
  await press("Don't Allow");
  expect(deny).toHaveBeenCalledTimes(1);
  expect(assign).toHaveBeenCalledWith(leave.address);
});

test("a refusal is explained, and nothing is left", async () => {
  setUp({ approve: async () => ({ status: "refused", reason: "expired" }) });
  await press("Allow");
  expect(screen.getByRole("alert").textContent).toContain("took too long");
  expect(assign).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Allow" }).hasAttribute("disabled")).toBe(false);
});

test("a failure on the way is explained too", async () => {
  setUp({ approve: async () => Promise.reject(new Error("unreachable")) });
  await press("Allow");
  expect(screen.getByRole("alert").textContent).toContain("Something went wrong");
});

test("picking an account, or using another one", async () => {
  const { choose } = setUp({ mode: "select-account" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Which Account for Robot?");
  expect(screen.getByRole("link", { name: "Use Another Account" }).getAttribute("href")).toBe(
    "/en/sign-in?request=ticket",
  );
  await press(/Rui Pires/);
  expect(choose).toHaveBeenCalledWith("rui");
  expect(assign).toHaveBeenCalledWith(leave.address);
});

test("while it works, one loader shows and nothing else can be pressed", async () => {
  let finish: (answer: typeof leave) => void = () => {};
  setUp({ approve: () => new Promise((resolve) => (finish = resolve)) });
  await press("Allow");
  expect(screen.getByRole("button", { name: "Don't Allow" }).hasAttribute("disabled")).toBe(true);
  await act(async () => finish(leave));
  // Leaving takes a moment: still nothing to press.
  expect(screen.getByRole("button", { name: "Don't Allow" }).hasAttribute("disabled")).toBe(true);
});

test("speaks Portuguese", () => {
  setUp({ locale: "pt" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Permitir que Robot Use a Sua Conta?");
  expect(screen.getByRole("button", { name: "Permitir" })).toBeTruthy();
});

test("a permission without a description shows its own name", () => {
  setUp({ scope: [{ key: "platform.job.delete", text: null }] });
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["platform.job.delete"]);
});
