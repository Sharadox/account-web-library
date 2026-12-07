// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { WaySwitch } from "@sharadox/account-web-library/way-switch";

afterEach(cleanup);

test("a switch the account may not use is disabled up front, with why; its own disabled state still counts", async () => {
  await act(async () =>
    render(
      withProhibitions(
        <>
          <WaySwitch
            way={{ action: "communication-setting", way: "write" }}
            label="Email"
            checked
            onChange={async () => true}
          />
          <WaySwitch
            way={{ action: "avatar", way: "write" }}
            label="Other"
            checked={false}
            onChange={async () => true}
          />
          <WaySwitch
            way={{ action: "avatar", way: "write" }}
            label="Locked"
            checked
            disabled
            onChange={async () => true}
          />
        </>,
        ["communication-setting", "write"],
      ),
    ),
  );
  expect(isProhibited(screen.getByRole("switch", { name: "Email" }))).toBe(true);
  expect((screen.getByRole("switch", { name: "Other" }) as HTMLInputElement).disabled).toBe(false);
  expect((screen.getByRole("switch", { name: "Locked" }) as HTMLInputElement).disabled).toBe(true);
});
