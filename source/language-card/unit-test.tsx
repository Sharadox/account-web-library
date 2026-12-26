// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { isProhibited, withProhibitions } from "@sharadox/account-web-library/test-prohibition";
import { LanguageCard, languageName } from "@sharadox/account-web-library/language-card";
import type { LanguageCardProperties } from "@sharadox/account-web-library/language-card/type";

afterEach(cleanup);

const card = (properties: Partial<LanguageCardProperties>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <LanguageCard
      locale="en"
      language={Promise.resolve({ language: "en", languages: ["en", "pt"] })}
      changeLanguage={vi.fn(async () => null)}
      {...properties}
    />
  </ToastProvider>
);

test("a language's name, in the reader's language, starting with a capital", () => {
  expect(languageName("en", "en")).toBe("English");
  expect(languageName("pt", "en")).toBe("Portuguese");
  expect(languageName("pt", "pt")).toBe("Português");
  expect(languageName("pt-PT", "en")).toBe("European Portuguese");
  expect(languageName("en", "pt")).toBe("Inglês");
});

test("while the language is on its way: the card, its label and a disabled Edit at once, a skeleton for the value", () => {
  render(card({ language: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { name: "Language" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("status", { name: "Loading…" })).toBeTruthy();
});

test("the language read-only; Edit offers the Application's languages, Save shows the new one at once", async () => {
  const changeLanguage = vi.fn(async (language: string) => (language === "pt" ? null : { reason: "x" }));
  await act(async () => render(card({ changeLanguage })));
  expect(screen.getByText("English")).toBeTruthy();
  // What the language is for is said once, by its section's description, not again in the card.
  expect(screen.queryByText(/The language of everything/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Language" }));
  expect(screen.getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["English", "Portuguese"]);
  fireEvent.click(screen.getByRole("option", { name: "Portuguese" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expect(changeLanguage).toHaveBeenCalledWith("pt");
  expect(screen.getByText("Portuguese")).toBeTruthy();
  expect(screen.getByText("Saved.")).toBeTruthy();
});

test("a refusal brings the form back with its reason", async () => {
  const changeLanguage = vi.fn(async () => ({ reason: "language-unsupported" }));
  await act(async () => render(card({ changeLanguage })));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expect(changeLanguage).toHaveBeenCalledWith("en");
  // Under the form and as a notification.
  expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
    "This Application doesn't speak that language.",
    "This Application doesn't speak that language.",
  ]);
});

test("when a Role prohibits changing the language, Edit is disabled up front, with why", async () => {
  await act(async () => render(withProhibitions(card({}), ["account-language", "write"])));
  expect(isProhibited(screen.getByRole("button", { name: "Edit" }))).toBe(true);
});
