// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SignOutScreen } from "@sharadox/account-web-library/sign-out-screen";
import type { SignOutScreenProperties } from "@sharadox/account-web-library/sign-out-screen/type";

afterEach(cleanup);

const ana = { accountId: "ana", name: "Ana Silva", identifier: "ana", pictureUrl: null };
const rui = { accountId: "rui", name: "Rui Pires", identifier: "rui", pictureUrl: null };
const setUp = (change: Partial<SignOutScreenProperties> = {}) => {
  const signOut = vi.fn(async () => {});
  render(<SignOutScreen locale="en" from="Platform" accounts={[ana]} stayHref="/en" signOut={signOut} {...change} />);
  return signOut;
};
const press = (name: RegExp | string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));
const sent = (signOut: ReturnType<typeof setUp>) =>
  (signOut.mock.calls as unknown as [FormData][]).map(([form]) => form.get("account"));

test("asks before signing out, and says who asked", async () => {
  const signOut = setUp();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Do You Want to Sign Out?");
  expect(screen.getByText(/Platform/)).toBeTruthy();
  expect(screen.getByText("@ana")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Stay Signed In" }).getAttribute("href")).toBe("/en");
  expect(screen.queryByRole("button", { name: "Sign Out of All Accounts" })).toBeNull();
  await press(/Sign Out/);
  expect(sent(signOut)).toEqual(["ana"]);
});

test("with several accounts, one of them or all", async () => {
  const signOut = setUp({ accounts: [ana, rui], from: null });
  expect(screen.queryByText(/You were sent here/)).toBeNull();
  await press(/@rui/);
  await press("Sign Out of All Accounts");
  expect(sent(signOut)).toEqual(["rui", ""]);
});

test("while it works, one loader shows and nothing else can be pressed", async () => {
  let finish = () => {};
  setUp({ accounts: [ana, rui], signOut: () => new Promise<void>((resolve) => (finish = resolve)) });
  await press(/@rui/);
  expect(screen.getAllByRole("button").every((button) => button.hasAttribute("disabled"))).toBe(true);
  expect(document.querySelectorAll("[aria-busy=true]")).toHaveLength(1);
  await act(async () => finish());
});

test("speaks Portuguese", () => {
  setUp({ locale: "pt" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Quer Sair?");
});
