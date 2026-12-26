// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ReturnAddressJump } from "@sharadox/account-web-library/return-address-jump";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  router.replace.mockClear();
});

test("someone already signed in goes on at once: another site by a plain navigation, never the router", async () => {
  const replace = vi.fn();
  vi.stubGlobal("location", { href: "https://development.account.example.com/en/authentication", replace });
  await act(async () => render(<ReturnAddressJump address="https://development.application.example.com/en/job" />));
  expect(replace).toHaveBeenCalledWith("https://development.application.example.com/en/job");
  expect(router.replace).not.toHaveBeenCalled();
});

test("this site's own page through the router; nothing shows meanwhile", async () => {
  vi.stubGlobal("location", { href: "https://development.account.example.com/en/authentication", replace: vi.fn() });
  const { container } = await act(async () => render(<ReturnAddressJump address="/en/data" />));
  expect(router.replace).toHaveBeenCalledWith("/en/data");
  expect(container.textContent).toBe("");
});
