// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { CodeDialog } from "@sharadox/account-web-library/code-dialog";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const paste = (text: string) =>
  fireEvent.paste(screen.getAllByRole("textbox")[0]!, { clipboardData: { getData: () => text } });

const at = (seconds: number) => new Date(Date.parse("2026-12-06T10:00:00.000Z") + seconds * 1_000).toISOString();

test("sends the code once the boxes are full, shows a refusal, and starts the boxes again", async () => {
  const submit = vi.fn(async (code: string) => (code === "111111" ? "That code isn't right." : null));
  render(
    <CodeDialog
      locale="en"
      open
      onClose={() => {}}
      title="Check Your Email"
      text={<p>We sent a code.</p>}
      onSubmit={submit}
    />,
  );
  expect(screen.getByRole("heading", { name: "Check Your Email" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Send a New Code/ })).toBeNull();
  await act(async () => paste("111111"));
  expect(submit).toHaveBeenCalledWith("111111");
  expect(screen.getByRole("alert").textContent).toBe("That code isn't right.");
  expect((screen.getAllByRole("textbox")[0] as HTMLInputElement).value).toBe("");
  await act(async () => paste("123456"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("counts down to the code's expiry and to the next code; then a new code, or only Cancel once expired", async () => {
  vi.useFakeTimers({ now: new Date(at(0)) });
  const close = vi.fn();
  const resend = vi.fn(async (): Promise<string | null> => null);
  const dialog = (expiresAt: string, resendAt: string) => (
    <CodeDialog
      locale="en"
      open
      onClose={close}
      title="Check Your Email"
      text={null}
      expiresAt={expiresAt}
      resendAt={resendAt}
      onSubmit={async () => null}
      onResend={resend}
    />
  );
  const { rerender } = render(dialog(at(65), at(60)));
  expect(screen.getByText("Expires In 1:05")).toBeTruthy();
  const waiting = screen.getByRole("button", { name: "Send a New Code In 1:00" }) as HTMLButtonElement;
  expect(waiting.disabled).toBe(true);
  await act(async () => vi.advanceTimersByTime(60_000));
  expect(screen.getByText("Expires In 0:05")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send a New Code" })));
  expect(resend).toHaveBeenCalledOnce();
  expect(screen.getByText("A new code is on its way.")).toBeTruthy();
  rerender(dialog(at(660), at(120)));
  expect(screen.getByText("Expires In 10:00")).toBeTruthy();
  // A refused new code says why.
  resend.mockResolvedValueOnce("Too many tries. Wait 1 minute.");
  await act(async () => vi.advanceTimersByTime(60_000));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send a New Code" })));
  expect(screen.getByRole("alert").textContent).toBe("Too many tries. Wait 1 minute.");
  await act(async () => vi.advanceTimersByTime(600_000));
  expect(screen.queryAllByRole("textbox")).toHaveLength(0);
  expect(screen.getByText("This code expired.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(close).toHaveBeenCalledOnce();
});

test("without a way to send a new one, an expired code can only be cancelled; closed, the count stops", async () => {
  vi.useFakeTimers({ now: new Date(at(0)) });
  const dialog = (open: boolean) => (
    <CodeDialog
      locale="pt"
      open={open}
      onClose={() => {}}
      title="Veja o Seu Email"
      text={null}
      expiresAt={at(1)}
      onSubmit={async () => null}
    />
  );
  const { rerender } = render(dialog(true));
  expect(screen.getByText("Expira Dentro de 0:01")).toBeTruthy();
  await act(async () => vi.advanceTimersByTime(1_000));
  expect(screen.getByText("Este código expirou.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Enviar Novo Código" })).toBeNull();
  expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
  rerender(dialog(false));
  await act(async () => vi.advanceTimersByTime(400));
  expect(screen.queryByText("Este código expirou.")).toBeNull();
});
