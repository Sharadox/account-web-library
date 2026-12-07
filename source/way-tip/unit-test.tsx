// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { WayTip } from "@sharadox/account-web-library/way-tip";

afterEach(cleanup);

test("a refused control gets a tip saying why; otherwise it stands alone", () => {
  render(
    <>
      <WayTip refusal="One of your Roles prohibits that.">
        <input aria-label="On" type="checkbox" disabled />
      </WayTip>
      <WayTip>
        <input aria-label="Off" type="checkbox" />
      </WayTip>
    </>,
  );
  expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe("One of your Roles prohibits that.");
  expect(screen.getByRole("checkbox", { name: "Off" }).parentElement?.hasAttribute("data-way-refused")).toBe(false);
});
