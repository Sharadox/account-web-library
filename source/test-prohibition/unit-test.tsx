// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { WayButton } from "@sharadox/account-web-library/way-button";

afterEach(cleanup);

test("prohibits the ways given, allows the rest, and tells a prohibited control by its tip", async () => {
  await act(async () =>
    render(
      withProhibitions(
        <>
          <WayButton way={{ action: "avatar", way: "delete" }}>Delete</WayButton>
          <WayButton way={{ action: "avatar", way: "write" }}>Change</WayButton>
          <WayButton way={{ action: "avatar", way: "write" }} disabled>
            Busy
          </WayButton>
        </>,
        ["avatar", "delete"],
      ),
    ),
  );
  expect(isProhibited(screen.getByRole("button", { name: "Delete" }))).toBe(true);
  expect(isProhibited(screen.getByRole("button", { name: "Change" }))).toBe(false);
  expect(isProhibited(screen.getByRole("button", { name: "Busy" }))).toBe(false);
});
