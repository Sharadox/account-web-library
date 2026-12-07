// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { WayGate } from "@sharadox/account-web-library/way-gate";
import { WayRefusalProvider } from "@sharadox/account-web-library/way-refusal";

afterEach(cleanup);

test("content the account may not read: a short notice in its place says why", async () => {
  render(
    <WayRefusalProvider
      locale="pt"
      answers={Promise.resolve([{ actionIdentifier: "account", way: "read", allowed: false, reason: "prohibition" }])}
    >
      <WayGate way={{ action: "account", way: "read" }}>
        <p>Name</p>
      </WayGate>
      <WayGate way={{ action: "avatar", way: "read" }}>
        <p>Avatar</p>
      </WayGate>
    </WayRefusalProvider>,
  );
  await act(async () => {});
  expect(screen.queryByText("Name")).toBeNull();
  expect(screen.getByRole("note").textContent).toBe("Uma das suas Funções proíbe isso.");
  expect(screen.getByText("Avatar")).toBeTruthy();
});

test("without a way, or while the answers are on their way, the content (its own skeleton) shows", () => {
  render(
    <WayRefusalProvider locale="en" answers={new Promise(() => {})}>
      <WayGate way={{ action: "account", way: "read" }}>
        <p>Name</p>
      </WayGate>
      <WayGate>
        <p>Other</p>
      </WayGate>
    </WayRefusalProvider>,
  );
  expect(screen.getByText("Name")).toBeTruthy();
  expect(screen.getByText("Other")).toBeTruthy();
});
