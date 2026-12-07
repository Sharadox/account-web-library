// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { RoleList } from "@sharadox/account-web-library/role-list";

afterEach(cleanup);

const words = { "shop.staff": "Staff", shop: "Shop", "shop.moderator": "Moderator" };

test("while the Roles are on their way: a card with skeletons, said once to be loading", () => {
  render(<RoleList locale="en" roles={new Promise(() => {})} words={words} />);
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("one card per Role, worded by the Application, never the Index one", async () => {
  await act(async () =>
    render(
      <RoleList
        locale="en"
        roles={Promise.resolve([
          { applicationIdentifier: "shop", roleIdentifier: "staff" },
          { applicationIdentifier: "shop", roleIdentifier: "index" },
          { applicationIdentifier: "forum", roleIdentifier: "moderator" },
        ])}
        words={words}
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
        roles={Promise.resolve([{ applicationIdentifier: "shop", roleIdentifier: "index" }])}
        words={{}}
      />,
    ),
  );
  expect(screen.getByText("Nenhuma Função.")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
});
