import type { ReactNode } from "react";
import { WayRefusalProvider } from "@sharadox/account-web-library/way-refusal";
import type { Way } from "@sharadox/account-web-library/way/type";

/** The refusal's words in English, as the tests read them. */
export const PROHIBITED = "One of your Roles prohibits that.";

/**
 * For this library's tests: `children` under a `WayRefusalProvider` whose account a Role prohibits `ways` (as
 * `[action, way]`); every other way allowed.
 *
 * @example
 * await act(async () => render(withProhibitions(card({}), ["avatar", "delete"])));
 */
export function withProhibitions(children: ReactNode, ...ways: [string, Way][]) {
  return (
    <WayRefusalProvider
      locale="en"
      answers={Promise.resolve(
        ways.map(([actionIdentifier, way]) => ({
          actionIdentifier,
          way,
          allowed: false as const,
          reason: "prohibition" as const,
        })),
      )}
    >
      {children}
    </WayRefusalProvider>
  );
}

/**
 * For this library's tests: whether a control is disabled and a tip right beside it says a Role prohibits it.
 *
 * @example
 * expect(isProhibited(screen.getByRole("button", { name: "Delete" }))).toBe(true);
 */
export function isProhibited(control: HTMLElement): boolean {
  const disabled = (control as HTMLButtonElement | HTMLInputElement).disabled;
  const tip = control.closest("[data-way-refused]")?.querySelector('[role="tooltip"]');
  return disabled && tip?.textContent === PROHIBITED;
}
