// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ApplicationBannedPage } from "@sharadox/account-web-library/application-banned-page";
import { ACCOUNT_WORDS } from "@sharadox/account-web-library/account-words";

afterEach(cleanup);

test("is the whole banned page: its title as the page's heading, why, and what the person can do", async () => {
  const signOut = vi.fn(async () => {});
  render(
    <ApplicationBannedPage
      locale="en"
      punishmentsHref="https://account.example.com/en/punishments"
      signOut={signOut}
    />,
  );
  expect(screen.getByRole("heading", { level: 1, name: "Your Account Is Banned" })).toBeTruthy();
  expect(screen.getByText(ACCOUNT_WORDS.applicationBanned.description.en)).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "What You Can Do" })).toBeTruthy();
  expect(
    screen.getByText("Open your Punishments on the account site to see why, appeal or download your data."),
  ).toBeTruthy();
  expect(screen.getByRole("link", { name: "Punishments" }).getAttribute("href")).toBe(
    "https://account.example.com/en/punishments",
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
  expect(signOut).toHaveBeenCalledOnce();
});

test("in Portuguese, and without Sign Out when the site gives none", () => {
  render(<ApplicationBannedPage locale="pt" punishmentsHref="/pt/punishments" />);
  expect(screen.getByRole("heading", { level: 1, name: "A Sua Conta Está Banida" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "O Que Pode Fazer" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Punições" }).getAttribute("href")).toBe("/pt/punishments");
  expect(screen.queryByRole("button")).toBeNull();
});
