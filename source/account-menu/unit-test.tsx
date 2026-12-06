// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AccountMenu } from "@sharadox/account-web-library/account-menu";
import type { AccountMenuProperties, SignedInAccounts } from "@sharadox/account-web-library/account-menu/type";

afterEach(cleanup);

const ana = {
  accountId: "a",
  name: "Ana Silva",
  identifier: "ana",
  avatarUrl: null,
  authorizationGroups: [
    { applicationIdentifier: "shop", groupIdentifier: "index" },
    { applicationIdentifier: "shop", groupIdentifier: "staff" },
    { applicationIdentifier: "blog", groupIdentifier: "editor" },
  ],
};
const bea = { accountId: "b", name: "Bea", identifier: "bea", avatarUrl: "/avatar/b.svg" };

const menu = (overrides: Partial<AccountMenuProperties> & { signedIn?: SignedInAccounts | null } = {}) => {
  const { signedIn = { current: ana, others: [] }, ...rest } = overrides;
  return render(
    <div>
      <AccountMenu
        locale="en"
        accounts={Promise.resolve(signedIn)}
        words={{ "shop.staff": "Staff" }}
        settingsHref="/en/account"
        addAccountHref="/en/account/authentication"
        switchAccount={vi.fn(async () => {})}
        signOut={vi.fn(async () => {})}
        {...rest}
      />
      <p>Outside</p>
    </div>,
  );
};

const open = () => fireEvent.click(screen.getByRole("button", { name: "Account Menu: Ana Silva" }));

test("while the accounts are on their way: a circle the Avatar's size; signed out: nothing", async () => {
  const { container } = menu({ accounts: new Promise(() => {}) });
  expect(container.querySelector('[role="status"]')).toBeTruthy();
  cleanup();
  await act(async () => void menu({ signedIn: null }));
  expect(screen.queryByRole("button")).toBeNull();
});

test("the Avatar opens who it is, its Authorization Groups (never Index), Account Settings, Add Account, Sign Out and Sign Out of All Accounts", async () => {
  await act(async () => void menu());
  open();
  expect(screen.getByText("@ana")).toBeTruthy();
  expect(screen.getByRole("list", { name: "Authorization Groups" }).textContent).toBe("Staffeditor");
  expect(screen.getByRole("link", { name: "Account Settings" }).getAttribute("href")).toBe("/en/account");
  expect(screen.getByRole("link", { name: "Add Account" }).getAttribute("href")).toBe("/en/account/authentication");
  expect(screen.getByRole("button", { name: "Sign Out" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Sign Out of All Accounts" })).toBeTruthy();
  expect(screen.queryByText("Switch To")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Account Settings" }));
  expect(screen.queryByRole("link", { name: "Account Settings" })).toBeNull();
  open();
  fireEvent.click(screen.getByRole("link", { name: "Add Account" }));
  expect(screen.queryByRole("link", { name: "Add Account" })).toBeNull();
});

test("no Authorization Groups but Index: no chips", async () => {
  await act(
    async () =>
      void menu({ signedIn: { current: { ...ana, authorizationGroups: [ana.authorizationGroups[0]!] }, others: [] } }),
  );
  open();
  expect(screen.queryByRole("list", { name: "Authorization Groups" })).toBeNull();
});

test("Escape, a click outside or the Avatar again closes it", async () => {
  await act(async () => void menu());
  open();
  fireEvent.keyDown(document, { key: "a" });
  fireEvent.pointerDown(screen.getByText("@ana"));
  expect(screen.queryByText("@ana")).not.toBeNull();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByText("@ana")).toBeNull();
  open();
  fireEvent.pointerDown(screen.getByText("Outside"));
  expect(screen.queryByText("@ana")).toBeNull();
  open();
  open();
  expect(screen.queryByText("@ana")).toBeNull();
});

test("signing out posts the account, or nothing for all, with a loader on its button", async () => {
  let finish: () => void = () => {};
  const signOut = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  await act(async () => void menu({ signOut }));
  open();
  const one = screen.getByRole("button", { name: "Sign Out" }).closest("form")!;
  expect((one.querySelector("input") as HTMLInputElement).value).toBe("a");
  const all = screen.getByRole("button", { name: "Sign Out of All Accounts" }).closest("form")!;
  expect((all.querySelector("input") as HTMLInputElement).value).toBe("");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
  expect(screen.getByRole("button", { name: "Sign Out" }).getAttribute("aria-busy")).toBe("true");
  await act(async () => finish());
  expect(screen.queryByText("@ana")).toBeNull();
});

test("the browser's other accounts to switch to, with a loader on the chosen one, then closed", async () => {
  let finish: () => void = () => {};
  const switchAccount = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  await act(async () => void menu({ signedIn: { current: ana, others: [bea] }, switchAccount }));
  open();
  expect(screen.getByText("Switch To")).toBeTruthy();
  const switchTo = screen.getByRole("button", { name: /Bea/ });
  expect((switchTo.closest("form")!.querySelector("input") as HTMLInputElement).value).toBe("b");
  await act(async () => fireEvent.click(switchTo));
  expect(switchAccount).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: /Bea/ }).getAttribute("aria-busy")).toBe("true");
  await act(async () => finish());
  expect(screen.queryByRole("button", { name: /Bea/ })).toBeNull();
});

test("opened at #choose-account (after an account is deleted), it shows the accounts to pick from", async () => {
  history.replaceState(null, "", "/en#choose-account");
  await act(async () => void menu({ signedIn: { current: ana, others: [bea] } }));
  expect(screen.getByText("@bea")).toBeTruthy();
  expect(location.hash).toBe("");
  cleanup();
  history.replaceState(null, "", "/en#choose-account");
  await act(async () => void menu());
  expect(screen.queryByText("@ana")).toBeNull();
  history.replaceState(null, "", "/en");
});
