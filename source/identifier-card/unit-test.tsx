// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { IdentifierCard } from "@sharadox/account-web-library/identifier-card";
import type { IdentifierCardProperties } from "@sharadox/account-web-library/identifier-card/type";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const card = (properties: Partial<IdentifierCardProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <IdentifierCard
      locale="en"
      identifier={Promise.resolve("ana")}
      identifierAvailability={vi.fn(async () => ({ available: true as const }))}
      setAccountIdentifier={vi.fn(async () => null)}
      {...properties}
    />
  </ToastProvider>
);

test("while the Identifier is on its way: the card, a skeleton, Edit and Copy disabled", () => {
  render(card({ identifier: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { name: "Identifier" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Copy Identifier" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("the Identifier with a copy button; typing checks it live, Save shows the new one at once", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  let late: (answer: { available: true }) => void = () => {};
  const identifierAvailability = vi.fn(async (value: string) => {
    if (value === "slow") return new Promise<{ available: true }>((resolve) => (late = resolve));
    return value === "bea" ? { available: false as const, reason: "taken" } : { available: true as const };
  });
  const setAccountIdentifier = vi.fn(async () => null);
  await act(async () => render(card({ identifierAvailability, setAccountIdentifier })));
  expect(screen.getByText("@ana")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy Identifier" })));
  expect(writeText).toHaveBeenCalledWith("ana");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  const field = screen.getByRole("textbox", { name: "Identifier" });
  expect(screen.getByText("@")).toBeTruthy();
  fireEvent.change(field, { target: { value: "be" } });
  fireEvent.change(field, { target: { value: "bea" } });
  await act(async () => vi.advanceTimersByTime(400));
  expect(identifierAvailability).toHaveBeenCalledOnce();
  expect(identifierAvailability).toHaveBeenCalledWith("bea");
  expect(screen.getByText("That identifier is taken. Try another.")).toBeTruthy();
  fireEvent.change(field, { target: { value: "carla" } });
  await act(async () => vi.advanceTimersByTime(400));
  expect(screen.getByText("Available.")).toBeTruthy();
  // Its own Identifier, or nothing typed, needs no check.
  fireEvent.change(field, { target: { value: "ana" } });
  await act(async () => vi.advanceTimersByTime(400));
  expect(identifierAvailability).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("Available.")).toBeNull();
  // An answer that comes after more typing is left unsaid.
  fireEvent.change(field, { target: { value: "slow" } });
  await act(async () => vi.advanceTimersByTime(400));
  fireEvent.change(field, { target: { value: "slower" } });
  await act(async () => late({ available: true }));
  expect(screen.queryByText("Available.")).toBeNull();
  fireEvent.change(field, { target: { value: " carla " } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expect(setAccountIdentifier).toHaveBeenCalledWith("carla");
  expect(screen.getByText("@carla")).toBeTruthy();
});

test("a refusal brings the form back with its reason", async () => {
  await act(async () => render(card({ setAccountIdentifier: vi.fn(async () => ({ reason: "prohibition" })) })));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
    "One of your Roles prohibits that.",
    "One of your Roles prohibits that.",
  ]);
});

test("when a Role prohibits changing the Identifier, Edit is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(card({}), ["identifier", "write"])));
  expect(isProhibited(screen.getByRole("button", { name: "Edit" }))).toBe(true);
});

/** The refusal shown on the field, once, and as a notification. */
const expectRefusedOn = (field: HTMLElement, words: string) => {
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(within(field.closest("form")!).getAllByText(words)).toHaveLength(1);
  const notifications = within(screen.getByRole("region", { name: "Communications" }));
  expect(notifications.getAllByRole("alert").map((alert) => alert.textContent)).toContain(words);
};

test("a refused Identifier shows once, on its field, and as a notification", async () => {
  await act(async () => render(card({ setAccountIdentifier: vi.fn(async () => ({ reason: "identifier-taken" })) })));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "bea" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expectRefusedOn(screen.getByRole("textbox", { name: "Identifier" }), "That identifier is taken. Try another.");
});

test("the server's refusal leaves the field as soon as the Identifier is changed, and comes back on the next refusal", async () => {
  const identifierAvailability = vi.fn(async () => ({ available: true as const }));
  await act(async () =>
    render(card({ identifierAvailability, setAccountIdentifier: vi.fn(async () => ({ reason: "identifier-taken" })) })),
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Identifier" }), { target: { value: "bea" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  const field = screen.getByRole("textbox", { name: "Identifier" });
  expectRefusedOn(field, "That identifier is taken. Try another.");
  // Changed: the refusal was about "bea", so it goes at once (the live check speaks for what is typed now).
  fireEvent.change(field, { target: { value: "bea2" } });
  expect(field.getAttribute("aria-invalid")).toBeNull();
  expect(within(field.closest("form")!).queryByText("That identifier is taken. Try another.")).toBeNull();
  // Saved again and refused again: it shows again.
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expectRefusedOn(screen.getByRole("textbox", { name: "Identifier" }), "That identifier is taken. Try another.");
});
