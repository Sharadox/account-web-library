// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AccountAvatar } from "@sharadox/account-web-library/account-avatar";
import { AccountMenu } from "@sharadox/account-web-library/account-menu";
import { setAvatarPreview } from "@sharadox/account-web-library/avatar-preview";
import type { AccountMenuProperties, SignedInAccounts } from "@sharadox/account-web-library/account-menu/type";

afterEach(cleanup);

const ana = {
  accountId: "a",
  name: "Ana Silva",
  identifier: "ana",
  avatarUrl: null,
  roles: [
    { applicationIdentifier: "shop", roleIdentifier: "index" },
    { applicationIdentifier: "shop", roleIdentifier: "staff" },
    { applicationIdentifier: "blog", roleIdentifier: "editor" },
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
        settingsHref="/en"
        addAccountHref="/en/authentication"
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

test("the Avatar opens who it is, its Roles (never Index), Account Settings, Add Account and Sign Out (Sign Out of All Accounts only with several)", async () => {
  await act(async () => void menu());
  open();
  expect(screen.getByText("@ana")).toBeTruthy();
  expect(screen.getByRole("list", { name: "Roles" }).textContent).toBe("Staffeditor");
  expect(screen.getByRole("link", { name: "Account Settings" }).getAttribute("href")).toBe("/en");
  expect(screen.getByRole("link", { name: "Add Account" }).getAttribute("href")).toBe("/en/authentication");
  expect(screen.getByRole("button", { name: "Sign Out" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Sign Out of All Accounts" })).toBeNull();
  expect(screen.queryByText("Switch To")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Account Settings" }));
  expect(screen.queryByRole("link", { name: "Account Settings" })).toBeNull();
  open();
  fireEvent.click(screen.getByRole("link", { name: "Add Account" }));
  expect(screen.queryByRole("link", { name: "Add Account" })).toBeNull();
});

test("no Roles but Index: no chips", async () => {
  await act(async () => void menu({ signedIn: { current: { ...ana, roles: [ana.roles[0]!] }, others: [] } }));
  open();
  expect(screen.queryByRole("list", { name: "Roles" })).toBeNull();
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
  await act(async () => void menu({ signedIn: { current: ana, others: [bea] }, signOut }));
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
  expect(screen.getByText("Switch To").nextElementSibling!.textContent).toBe(
    "Other Accounts signed in on this device. Choose one to use it instead.",
  );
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

test("a picture just chosen shows at once on the account in use's Avatar (never another's), until another account is in use", async () => {
  const { rerender } = await act(async () => menu({ signedIn: { current: ana, others: [bea] } }));
  act(() => setAvatarPreview({ url: "blob:chosen", over: null }));
  const bar = () => screen.getByRole("button", { name: "Account Menu: Ana Silva" }).querySelector("img");
  expect(bar()!.getAttribute("src")).toBe("blob:chosen");
  open();
  expect(screen.getByRole("button", { name: /Bea/ }).querySelector("img")!.getAttribute("src")).toContain("b.svg");
  // Bea in use now: the preview is over.
  const signedIn = Promise.resolve({ current: { ...bea, roles: [] }, others: [ana] });
  await act(async () =>
    rerender(
      <div>
        <AccountMenu
          locale="en"
          accounts={signedIn}
          words={{}}
          settingsHref="/en"
          addAccountHref="/en/authentication"
          switchAccount={vi.fn(async () => {})}
          signOut={vi.fn(async () => {})}
        />
      </div>,
    ),
  );
  await act(async () => rerender(<div />));
  render(<AccountAvatar name="Ana Silva" avatarUrl={null} preview />);
  expect(screen.getByText("AS")).toBeTruthy();
});

test("the Avatar's button is the bar's secondary button: the account icon without a picture, the picture inside it with one", async () => {
  await act(async () => void menu());
  const trigger = screen.getByRole("button", { name: "Account Menu: Ana Silva" });
  // The interface's Button (its words' box), outlined like the Sign In button it replaces.
  expect(trigger.querySelector("[data-button-label]")).toBeTruthy();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  // No picture: the account icon, never the initials.
  expect(trigger.querySelector("svg")).toBeTruthy();
  expect(trigger.textContent).not.toContain("AS");
  expect(trigger.querySelector("img")).toBeNull();
  fireEvent.click(trigger);
  // Open, it says so (and the interface draws it active).
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  cleanup();
  await act(async () => void menu({ signedIn: { current: { ...ana, avatarUrl: "/avatar/a.svg" }, others: [] } }));
  const withPicture = screen.getByRole("button", { name: "Account Menu: Ana Silva" });
  expect(withPicture.querySelector("img")!.getAttribute("src")).toContain("a.svg");
  expect(withPicture.querySelector("[data-button-label]")).toBeTruthy();
});
