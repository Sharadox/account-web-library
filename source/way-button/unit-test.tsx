// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { WayRefusalProvider } from "@sharadox/account-web-library/way-refusal";

afterEach(cleanup);

test("a way the account may not do: the button is disabled up front, and a tip says why", async () => {
  const pressed = vi.fn();
  render(
    <WayRefusalProvider
      locale="en"
      answers={Promise.resolve([{ actionIdentifier: "avatar", way: "delete", allowed: false, reason: "prohibition" }])}
    >
      <WayButton way={{ action: "avatar", way: "delete" }} onClick={pressed}>
        Delete
      </WayButton>
      <WayButton way={{ action: "avatar", way: "write" }} onClick={pressed}>
        Change
      </WayButton>
    </WayRefusalProvider>,
  );
  await act(async () => {});
  const remove = screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement;
  expect(remove.disabled).toBe(true);
  expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe("One of your Roles prohibits that.");
  const change = screen.getByRole("button", { name: "Change" }) as HTMLButtonElement;
  expect(change.disabled).toBe(false);
  fireEvent.click(change);
  expect(pressed).toHaveBeenCalledOnce();
});

test("its own disabled state still counts", () => {
  render(
    <WayButton way={{ action: "avatar", way: "write" }} disabled>
      Change
    </WayButton>,
  );
  expect((screen.getByRole("button", { name: "Change" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
});

test("a reason of its own: disabled, with a tip saying it; the way's refusal wins over it", async () => {
  render(
    <WayRefusalProvider
      locale="en"
      answers={Promise.resolve([{ actionIdentifier: "contact", way: "delete", allowed: false, reason: "prohibition" }])}
    >
      <WayButton reason="Keep one." onClick={vi.fn()}>
        Remove
      </WayButton>
      <WayButton way={{ action: "contact", way: "delete" }} reason="Keep one.">
        Prohibited
      </WayButton>
    </WayRefusalProvider>,
  );
  await act(async () => {});
  expect((screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(true);
  const tips = screen.getAllByRole("tooltip", { hidden: true }).map((tip) => tip.textContent);
  expect(tips).toEqual(["Keep one.", "One of your Roles prohibits that."]);
});
