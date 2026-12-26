// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";
import { RoleList } from "@sharadox/account-web-library/role-list";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const words = { "shop.staff": "Staff", shop: "Shop", "shop.moderator": "Moderator" };

test("while the Roles are on their way: a card with skeletons, said once to be loading", () => {
  render(<RoleList locale="en" roles={new Promise(() => {})} words={words} readAccountRolePage={vi.fn()} />);
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("one card per Role, worded by the Application, never the Index one", async () => {
  await act(async () =>
    render(
      <RoleList
        locale="en"
        roles={Promise.resolve({
          items: [
            { applicationIdentifier: "shop", roleIdentifier: "staff" },
            { applicationIdentifier: "shop", roleIdentifier: "index" },
            { applicationIdentifier: "forum", roleIdentifier: "moderator" },
          ],
          nextCursor: null,
        })}
        words={words}
        readAccountRolePage={vi.fn()}
      />,
    ),
  );
  const items = screen.getAllByRole("listitem");
  expect(items.map((item) => item.textContent)).toEqual(["StaffShop", "moderatorforum"]);
});

test("no Role: says so", async () => {
  await act(async () =>
    render(
      <RoleList
        locale="pt"
        roles={Promise.resolve({
          items: [{ applicationIdentifier: "shop", roleIdentifier: "index" }],
          nextCursor: null,
        })}
        words={{}}
        readAccountRolePage={vi.fn()}
      />,
    ),
  );
  expect(screen.getByText("Nenhuma Função.")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
});

test("the next page comes as the list's end scrolls near, with a skeleton while on its way", async () => {
  const scroll = stubScroll();
  let finish: (page: {
    items: { applicationIdentifier: string; roleIdentifier: string }[];
    nextCursor: null;
  }) => void = () => {};
  const readAccountRolePage = vi.fn(
    () =>
      new Promise<{ items: { applicationIdentifier: string; roleIdentifier: string }[]; nextCursor: null }>(
        (resolve) => (finish = resolve),
      ),
  );
  await act(async () =>
    render(
      <RoleList
        locale="en"
        roles={Promise.resolve({
          items: [{ applicationIdentifier: "shop", roleIdentifier: "staff" }],
          nextCursor: "2",
        })}
        readAccountRolePage={readAccountRolePage}
        words={words}
      />,
    ),
  );
  act(() => scroll.reveal());
  expect(readAccountRolePage).toHaveBeenCalledWith("2");
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  await act(async () =>
    finish({ items: [{ applicationIdentifier: "forum", roleIdentifier: "moderator" }], nextCursor: null }),
  );
  expect(screen.getByText("moderator")).toBeTruthy();
  expect(screen.queryByRole("status", { name: "Loading…" })).toBeNull();
});
