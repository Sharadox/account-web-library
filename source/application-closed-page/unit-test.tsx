// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApplicationClosedPage } from "@sharadox/account-web-library/application-closed-page";
import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";

afterEach(cleanup);

test("is the whole Not Open Yet page: its title as the page's heading, why, and what the person can do", async () => {
  let finish: () => void = () => {};
  const signOut = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  render(<ApplicationClosedPage locale="en" accountSettingsHref="https://account.example.com/en" signOut={signOut} />);
  expect(screen.getByRole("heading", { level: 1, name: "Not Open Yet" })).toBeTruthy();
  expect(screen.getByText(ACCOUNT_WORDS.applicationClosed.description.en)).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "What You Can Do" })).toBeTruthy();
  expect(
    screen.getByText("Open your Account Settings on the account site, or ask the owner to let you in."),
  ).toBeTruthy();
  expect(screen.getByRole("link", { name: "Account Settings" }).getAttribute("href")).toBe(
    "https://account.example.com/en",
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
  expect(signOut).toHaveBeenCalledOnce();
  await act(async () => finish());
});

test("in Portuguese, and without Sign Out when the site gives none", () => {
  render(<ApplicationClosedPage locale="pt" accountSettingsHref="/pt" />);
  expect(screen.getByRole("heading", { level: 1, name: "Ainda Não Está Aberta" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "O Que Pode Fazer" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Definições da Conta" }).getAttribute("href")).toBe("/pt");
  expect(screen.queryByRole("button")).toBeNull();
});
