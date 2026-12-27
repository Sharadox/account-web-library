// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { RecoveryPhraseDialog } from "@sharadox/account-web-library/recovery-phrase-dialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const WORDS = Array.from({ length: 24 }, (_, index) => `word${index + 1}`);
const PHRASE = WORDS.join(" ");

const WARNING =
  "Keep these 24 words somewhere safe. They and your passkeys are the only ways to open your data. If you lose them all, your data is gone for good: Sharadox can't recover it, and nobody else can.";

test("first the warning and the box to check, before any word shows; then the words; then three typed back to save", async () => {
  const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const onClose = vi.fn();
  render(
    <RecoveryPhraseDialog
      locale="en"
      applicationName="Sharadox"
      open
      phrase={PHRASE}
      onSave={onSave}
      onClose={onClose}
    />,
  );
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText(WARNING)).toBeTruthy();
  expect(dialog.textContent).not.toContain("word1");
  const show = within(dialog).getByRole("button", { name: "Show the Words" }) as HTMLButtonElement;
  expect(show.disabled).toBe(true);
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "I Understand That Sharadox Can't Recover My Data" }));
  expect(show.disabled).toBe(false);
  fireEvent.click(show);
  const list = within(dialog).getByRole("list");
  expect(
    within(list)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(WORDS);
  fireEvent.click(within(dialog).getByRole("button", { name: "I Kept Them" }));
  const fields = within(dialog).getAllByRole("textbox");
  expect(fields).toHaveLength(3);
  const save = within(dialog).getByRole("button", { name: "Save" }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  const positions = within(dialog)
    .getAllByText(/^Word \d+$/)
    .map((label) => Number(label.textContent!.slice(5)));
  expect(positions).toHaveLength(3);
  expect(new Set(positions).size).toBe(3);
  fields.forEach((field, index) => fireEvent.change(field, { target: { value: ` WORD${positions[index]} ` } }));
  expect(save.disabled).toBe(false);
  fireEvent.change(fields[0]!, { target: { value: "wrong" } });
  expect(save.disabled).toBe(true);
  fireEvent.change(fields[0]!, { target: { value: `word${positions[0]}` } });
  await act(async () => fireEvent.click(save));
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(save));
  expect(onClose).toHaveBeenCalled();
});

test("the words can be copied and downloaded as a text file", async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const createObjectURL = vi.fn(() => "blob:phrase");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(
    <RecoveryPhraseDialog
      locale="en"
      applicationName="Sharadox"
      open
      phrase={PHRASE}
      onSave={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Show the Words" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy" })));
  expect(writeText).toHaveBeenCalledWith(PHRASE);
  fireEvent.click(screen.getByRole("button", { name: "Download as a Text File" }));
  expect(createObjectURL).toHaveBeenCalled();
  expect(click).toHaveBeenCalled();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:phrase");
  click.mockRestore();
});

test("closed, nothing shows; closing starts again from the warning", () => {
  const onClose = vi.fn();
  const { rerender } = render(
    <RecoveryPhraseDialog
      locale="pt"
      applicationName="Sharadox"
      open={false}
      phrase={PHRASE}
      onSave={vi.fn()}
      onClose={onClose}
    />,
  );
  expect(screen.queryByText(/24 palavras/)).toBeNull();
  rerender(
    <RecoveryPhraseDialog
      locale="pt"
      applicationName="Sharadox"
      open
      phrase={PHRASE}
      onSave={vi.fn()}
      onClose={onClose}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Mostrar as Palavras" }));
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(onClose).toHaveBeenCalled();
  rerender(
    <RecoveryPhraseDialog
      locale="pt"
      applicationName="Sharadox"
      open={false}
      phrase={PHRASE}
      onSave={vi.fn()}
      onClose={onClose}
    />,
  );
  rerender(
    <RecoveryPhraseDialog
      locale="pt"
      applicationName="Sharadox"
      open
      phrase={PHRASE}
      onSave={vi.fn()}
      onClose={onClose}
    />,
  );
  expect(screen.getByText(/Guarde estas 24 palavras/)).toBeTruthy();
});
