// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { TestDataResetCard } from "@sharadox/account-web-library/test-data-reset-card";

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
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (locale: "en" | "pt" = "en") =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <TestDataResetCard locale={locale} href="/api/test-data/reset" signInHref={`/${locale}/account/authentication`} />
    </ToastProvider>,
  );
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test("asks first; Cancel or Close changes nothing; Reset posts, with a loader, then goes to sign in", async () => {
  let finish: (response: Response) => void = () => {};
  const post = vi.fn<(href: string, init: RequestInit) => Promise<Response>>(
    () => new Promise<Response>((resolve) => (finish = resolve)),
  );
  vi.stubGlobal("fetch", post);
  card();
  expect(screen.getByText(/Development only/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reset Test Data" }));
  expect(screen.getByRole("dialog").getAttribute("open")).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: "Reset Test Data" }));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Reset Test Data" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Reset" })));
  expect(post).toHaveBeenCalledWith("/api/test-data/reset", { method: "POST" });
  expect(screen.getByRole("button", { name: "Reset Test Data" }).getAttribute("aria-busy")).toBe("true");
  await act(async () => finish(answer({ status: "done", accounts: ["ana"] })));
  expect(screen.getByText("Test data reset.")).toBeTruthy();
  expect(router.replace).toHaveBeenCalledWith("/en/account/authentication");
  expect(router.refresh).toHaveBeenCalled();
});

test("refused or failed: says why and stays; in Portuguese too", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => answer({ status: "refused", reason: "environment" }, 403)),
  );
  card("pt");
  fireEvent.click(screen.getByRole("button", { name: "Repor Dados de Teste" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Repor" })));
  expect(screen.getByText("Algo correu mal. Tente novamente.")).toBeTruthy();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("offline");
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Repor Dados de Teste" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Repor" })));
  expect(screen.getAllByText("Algo correu mal. Tente novamente.").length).toBeGreaterThan(0);
  expect(router.replace).not.toHaveBeenCalled();
});
