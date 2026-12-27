// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { AuthenticationScreen } from "@sharadox/account-web-library/authentication-screen";
import { AuthenticationScreenFallback } from "@sharadox/account-web-library/authentication-screen-fallback";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
afterEach(cleanup);

const never = () => new Promise<never>(() => {});
const actions = {
  challenge: vi.fn(never),
  start: vi.fn(never),
  requestCode: vi.fn(never),
  prove: vi.fn(never),
  complete: vi.fn(never),
  identifierAvailability: vi.fn(never),
  createAccount: vi.fn(never),
};

/** The markup without what only says whether it can be used yet. */
const shape = (html: string) => html.replaceAll(/ disabled=""/g, "").replaceAll(/ aria-disabled="true"/g, "");

test.each(["en", "pt"] as const)(
  "the fallback is the screen's first view, the same boxes, so nothing moves when the screen arrives (%s)",
  (locale) => {
    const fallback = render(<AuthenticationScreenFallback locale={locale} />).container.innerHTML;
    cleanup();
    const arrived = render(
      <ToastProvider label="Communications" dismissLabel="Dismiss">
        <AuthenticationScreen locale={locale} returnAddress="/en" rulesHref="/en/rules" {...actions} />
      </ToastProvider>,
    ).container.querySelector("section")!.outerHTML;
    expect(shape(fallback)).toBe(shape(arrived));
  },
);

test("the fallback accepts nothing until the screen arrives: its heading at once, its buttons disabled", () => {
  render(<AuthenticationScreenFallback locale="en" />);
  expect(screen.getByRole("heading", { level: 1, name: "Sign In or Create Account" })).toBeTruthy();
  const buttons = screen.getAllByRole("button");
  expect(buttons.map((button) => button.textContent)).toEqual(["Identifier", "Email"]);
  for (const button of buttons) expect((button as HTMLButtonElement).disabled).toBe(true);
});

test("the fallback is a client component, so a server page can pass it as its Suspense fallback (its buttons take onClick)", () => {
  expect(readFileSync("source/authentication-screen-fallback/index.tsx", "utf8")).toMatch(/^"use client";\n/);
});

test.each(["en", "pt"] as const)(
  "with passkeys, the fallback shows Sign In With a Passkey too, so the screen with startPasskey doesn't move either (%s)",
  (locale) => {
    const fallback = render(<AuthenticationScreenFallback locale={locale} passkey />).container.innerHTML;
    cleanup();
    const arrived = render(
      <ToastProvider label="Communications" dismissLabel="Dismiss">
        <AuthenticationScreen
          locale={locale}
          returnAddress="/en"
          rulesHref="/en/rules"
          {...actions}
          startPasskey={vi.fn(never)}
        />
      </ToastProvider>,
    ).container.querySelector("section")!.outerHTML;
    expect(shape(fallback)).toBe(shape(arrived));
    expect(fallback).toContain(locale === "en" ? "Sign In With a Passkey" : "Chave de Acesso");
  },
);

test("the fallback's passkey button is disabled until the screen arrives, and starts the passkey once it has", async () => {
  render(<AuthenticationScreenFallback locale="en" passkey />);
  expect(screen.getByRole("button", { name: "Sign In With a Passkey" })).toHaveProperty("disabled", true);
  cleanup();
  const onPasskey = vi.fn();
  render(<AuthenticationScreenFallback locale="en" passkey onPick={vi.fn()} onPasskey={onPasskey} />);
  screen.getByRole("button", { name: "Sign In With a Passkey" }).click();
  expect(onPasskey).toHaveBeenCalledOnce();
});
