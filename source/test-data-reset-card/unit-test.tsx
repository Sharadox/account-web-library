// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { TestDataResetCard } from "@sharadox/account-web-library/test-data-reset-card";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => {
  router.replace.mockClear();
  router.refresh.mockClear();
});
afterEach(cleanup);

const card = (resetTestData: () => Promise<ScreenAnswer>, locale: "en" | "pt" = "en") =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <TestDataResetCard
        locale={locale}
        resetTestData={resetTestData}
        signInHref={`/${locale}/account/authentication`}
      />
    </ToastProvider>,
  );

test("asks first; Cancel changes nothing; Reset Test Data resets, with a loader, then goes to sign in", async () => {
  let finish: (answer: ScreenAnswer) => void = () => {};
  const resetTestData = vi.fn(() => new Promise<ScreenAnswer>((resolve) => (finish = resolve)));
  card(resetTestData);
  expect(screen.getByText(/Development only/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reset Test Data" }));
  expect(screen.getByRole("dialog").getAttribute("open")).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(resetTestData).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Reset Test Data" }));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(resetTestData).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Reset Test Data" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Reset" })));
  expect(resetTestData).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Reset Test Data" }).getAttribute("aria-busy")).toBe("true");
  await act(async () => finish(null));
  expect(screen.getByText("Test data reset.")).toBeTruthy();
  expect(router.replace).toHaveBeenCalledWith("/en/account/authentication");
  expect(router.refresh).toHaveBeenCalled();
});

test("refused: says why and stays; in Portuguese too", async () => {
  card(
    vi.fn(async () => ({ reason: "who-knows" })),
    "pt",
  );
  fireEvent.click(screen.getByRole("button", { name: "Repor Dados de Teste" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Repor" })));
  expect(screen.getByText("Algo correu mal. Tente novamente.")).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
});
