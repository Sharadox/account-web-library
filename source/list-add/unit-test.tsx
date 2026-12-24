// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, test } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { useListAdd } from "@sharadox/account-web-library/list-add";
import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";

afterEach(cleanup);

let add: ReturnType<typeof useListAdd>;
function Probe() {
  const shown = useListAdd("en");
  useEffect(() => {
    add = shown;
  });
  return null;
}

test("runs the addition: null once done, else the refusal's words for its field (said as a notification too)", async () => {
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <Probe />
    </ToastProvider>,
  );
  expect(
    await act(() =>
      add(
        (send) => send(),
        async () => null,
        ACCOUNT_WORDS.common.added,
      ),
    ),
  ).toBeNull();
  expect(screen.getByText("Added.")).toBeTruthy();
  const refused = await act(() =>
    add(
      (send) => send(),
      async () => ({ reason: "defined-identifier-taken" }),
      ACCOUNT_WORDS.common.added,
    ),
  );
  expect(refused).toBe("That identifier is taken (capitals don't count). Try another.");
  expect(screen.getByRole("alert").textContent).toBe(refused);
  // Failed without an answer (offline): said as a notification only, nothing for the field.
  expect(
    await act(() =>
      add(
        (send) => send(),
        async () => {
          throw new Error("offline");
        },
        ACCOUNT_WORDS.common.added,
      ),
    ),
  ).toBeNull();
});
