// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApplicationBanned } from "@sharadox/account-web-library/application-banned";
import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";

afterEach(cleanup);

test("says the account is banned and where to see why and appeal, with Punishments and Sign Out", async () => {
  let finish: () => void = () => {};
  const signOut = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  render(
    <ApplicationBanned locale="en" punishmentsHref="https://account.example.com/en/punishments" signOut={signOut} />,
  );
  expect(screen.getByRole("heading", { name: "Your Account Is Banned" })).toBeTruthy();
  expect(
    screen.getByText(
      "Your account is banned, so this application is closed to it. Your account's Punishments area says why, and lets you appeal or download your data.",
    ),
  ).toBeTruthy();
  expect(screen.getByRole("link", { name: "Punishments" }).getAttribute("href")).toBe(
    "https://account.example.com/en/punishments",
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
  expect(signOut).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Sign Out" }).getAttribute("aria-busy")).toBe("true");
  await act(async () => finish());
  expect(screen.getByRole("button", { name: "Sign Out" }).getAttribute("aria-busy")).not.toBe("true");
});

test("in Portuguese, and without Sign Out when the site gives none", () => {
  render(<ApplicationBanned locale="pt" punishmentsHref="/pt/punishments" />);
  expect(screen.getByRole("heading", { name: "A Sua Conta Está Banida" })).toBeTruthy();
  expect(screen.getByText(ACCOUNT_WORDS.applicationBanned.description.pt)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Punições" }).getAttribute("href")).toBe("/pt/punishments");
  expect(screen.queryByRole("button", { name: "Terminar Sessão" })).toBeNull();
});
