// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AuthorizationGroupList } from "@sharadox/account-web-library/authorization-group-list";

afterEach(cleanup);

const words = { "shop.staff": "Staff", shop: "Shop", "shop.moderator": "Moderator" };

test("while the groups are on their way: a card with skeletons, said once to be loading", () => {
  render(<AuthorizationGroupList locale="en" groups={new Promise(() => {})} words={words} />);
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("one card per group, worded by the Application, never the Index one", async () => {
  await act(async () =>
    render(
      <AuthorizationGroupList
        locale="en"
        groups={Promise.resolve([
          { applicationIdentifier: "shop", groupIdentifier: "staff" },
          { applicationIdentifier: "shop", groupIdentifier: "index" },
          { applicationIdentifier: "forum", groupIdentifier: "moderator" },
        ])}
        words={words}
      />,
    ),
  );
  const items = screen.getAllByRole("listitem");
  expect(items.map((item) => item.textContent)).toEqual(["StaffShop", "moderatorforum"]);
});

test("in no group: says so", async () => {
  await act(async () =>
    render(
      <AuthorizationGroupList
        locale="pt"
        groups={Promise.resolve([{ applicationIdentifier: "shop", groupIdentifier: "index" }])}
        words={{}}
      />,
    ),
  );
  expect(screen.getByText("Em nenhum Grupo de Autorização.")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
});
