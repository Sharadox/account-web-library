// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { WayRefusalProvider, useWayRefusal } from "@sharadox/account-web-library/way-refusal";
import type { ActionWay } from "@sharadox/account-web-library/way-refusal/type";
import type { WayAnswer } from "@sharadox/account-web-library/way-answer-list/type";

afterEach(cleanup);

function Probe({ way }: { way?: ActionWay }) {
  const { disabled, refusal } = useWayRefusal(way);
  return <p>{`${disabled ? "disabled" : "enabled"}${refusal ? `: ${refusal}` : ""}`}</p>;
}

const answers: WayAnswer[] = [
  { actionIdentifier: "account", way: "read", allowed: false, reason: "prohibition" },
  { actionIdentifier: "account-name", way: "write", allowed: true },
  { actionIdentifier: "identifier", way: "write", allowed: false, reason: "authentication" },
  { actionIdentifier: "secret", way: "read", allowed: false, reason: "authorization" },
  { actionIdentifier: "job", way: "read", allowed: false, reason: "closed" },
];

test("without a provider (or without a way) everything is enabled: the server still decides", () => {
  render(
    <>
      <Probe way={{ action: "account", way: "read" }} />
      <Probe />
    </>,
  );
  expect(screen.getAllByText("enabled")).toHaveLength(2);
});

test("disabled while the answers are on their way, then only what a Role prohibits or nothing permits, with why", async () => {
  let resolve!: (value: WayAnswer[]) => void;
  const pending = new Promise<WayAnswer[]>((done) => (resolve = done));
  render(
    <WayRefusalProvider locale="pt" answers={pending}>
      <Probe way={{ action: "account", way: "read" }} />
      <Probe way={{ action: "account-name", way: "write" }} />
      <Probe way={{ action: "identifier", way: "write" }} />
      <Probe way={{ action: "secret", way: "read" }} />
      <Probe way={{ action: "job", way: "read" }} />
      <Probe way={{ action: "unknown", way: "read" }} />
      <Probe />
    </WayRefusalProvider>,
  );
  expect(screen.getAllByText("disabled")).toHaveLength(6);
  await act(async () => resolve(answers));
  expect(screen.getAllByRole("paragraph").map((line) => line.textContent)).toEqual([
    "disabled: Uma das suas Funções proíbe isso.",
    "enabled",
    // A way that asks for a recent Authentication stays enabled: pressing it asks for one.
    "enabled",
    expect.stringMatching(/^disabled: .+/),
    // An Application not open yet to the account.
    "disabled: Esta aplicação ainda não está aberta para si.",
    // Unknown to the Application: the server answers when it is tried.
    "enabled",
    "enabled",
  ]);
});

test("no answers (the account may not read them): everything enabled", async () => {
  render(
    <WayRefusalProvider locale="en" answers={Promise.resolve(null)}>
      <Probe way={{ action: "account", way: "read" }} />
    </WayRefusalProvider>,
  );
  expect(await screen.findByText("enabled")).toBeTruthy();
});

test("newer answers win: answers replaced before they arrive are never shown", async () => {
  let resolveOld!: (value: WayAnswer[]) => void;
  const old = new Promise<WayAnswer[]>((done) => (resolveOld = done));
  const view = render(
    <WayRefusalProvider locale="en" answers={old}>
      <Probe way={{ action: "account", way: "read" }} />
    </WayRefusalProvider>,
  );
  view.rerender(
    <WayRefusalProvider locale="en" answers={Promise.resolve([])}>
      <Probe way={{ action: "account", way: "read" }} />
    </WayRefusalProvider>,
  );
  expect(await screen.findByText("enabled")).toBeTruthy();
  await act(async () => resolveOld(answers));
  expect(screen.getByRole("paragraph").textContent).toBe("enabled");
});
