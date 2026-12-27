// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApplicationClosed } from "@sharadox/account-web-library/application-closed";
import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";

afterEach(cleanup);

test("says the application isn't open yet and why, with Account Settings and Sign Out", async () => {
  let finish: () => void = () => {};
  const signOut = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  render(<ApplicationClosed locale="en" accountSettingsHref="https://account.example.com/en" signOut={signOut} />);
  expect(screen.getByRole("heading", { name: "Not Open Yet" })).toBeTruthy();
  expect(
    screen.getByText(
      "This application isn't open to everyone yet. Only its owner and the people the owner lets in can use it. Ask the owner if you should have access.",
    ),
  ).toBeTruthy();
  expect(screen.getByRole("link", { name: "Account Settings" }).getAttribute("href")).toBe(
    "https://account.example.com/en",
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
  expect(signOut).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Sign Out" }).getAttribute("aria-busy")).toBe("true");
  await act(async () => finish());
  expect(screen.getByRole("button", { name: "Sign Out" }).getAttribute("aria-busy")).not.toBe("true");
});

test("in Portuguese, and without Sign Out when the site gives none", () => {
  render(<ApplicationClosed locale="pt" accountSettingsHref="/pt" />);
  expect(screen.getByRole("heading", { name: "Ainda Não Está Aberta" })).toBeTruthy();
  expect(screen.getByText(ACCOUNT_WORDS.applicationClosed.description.pt)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Definições da Conta" }).getAttribute("href")).toBe("/pt");
  expect(screen.queryByRole("button", { name: "Terminar Sessão" })).toBeNull();
});
