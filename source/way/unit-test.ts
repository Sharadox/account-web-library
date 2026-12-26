import { expect, test } from "vitest";
import { WAYS, isWay, wayTables } from "@sharadox/account-web-library/way";

test("an Action is done in four ways, each with its own tables", () => {
  expect(WAYS).toEqual(["create", "read", "write", "delete"]);
  expect(WAYS.every(isWay)).toBe(true);
  expect(isWay("update")).toBe(false);
  expect(wayTables("read")).toEqual({
    action: "action_read",
    actionColumn: "action_read_id",
    authenticationRequired: "authentication_required_action_read",
    roleAction: "role_action_read",
    roleActionColumn: "role_action_read_id",
    permission: "role_action_read_permission",
    prohibition: "role_action_read_prohibition",
    accessAction: "access_action_read",
  });
});
