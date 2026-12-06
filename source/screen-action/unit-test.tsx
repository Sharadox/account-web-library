// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

afterEach(cleanup);

let run: ReturnType<typeof useScreenAction>;
function Runner() {
  run = useScreenAction("en");
  return null;
}

test("runs an action: a communication when done, the refusal explained, a failure apologized for", async () => {
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <Runner />
    </ToastProvider>,
  );
  let result = false;
  await act(async () => {
    result = await run(async () => null, ACCOUNT_WORDS.common.saved);
  });
  expect(result).toBe(true);
  expect(screen.getByText("Saved.")).toBeTruthy();
  await act(async () => {
    result = await run(async (): Promise<ScreenAnswer> => ({ reason: "defined-identifier-taken" }));
  });
  expect(result).toBe(false);
  expect(screen.getByText("That identifier is taken (capitals don't count). Try another.")).toBeTruthy();
  await act(async () => {
    result = await run(async () => {
      throw new Error("offline");
    });
  });
  expect(result).toBe(false);
  expect(screen.getByText("Something went wrong. Please try again.")).toBeTruthy();
  await act(async () => {
    result = await run(async () => null);
  });
  expect(screen.getByText("Done.")).toBeTruthy();
});
