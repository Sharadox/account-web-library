// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AccountButton } from "@sharadox/account-web-library/account-button";

afterEach(cleanup);

test("signed out: the Account button, leading to the Authentication page", async () => {
  await act(async () =>
    render(<AccountButton locale="en" href="/en/account/authentication" signedIn={Promise.resolve(false)} />),
  );
  expect(screen.getByRole("link", { name: "Account" }).getAttribute("href")).toBe("/en/account/authentication");
});

test("signed in, or not known yet: nothing", async () => {
  const { container } = render(
    <AccountButton locale="pt" href="/pt/account/authentication" signedIn={new Promise(() => {})} />,
  );
  expect(container.innerHTML).toBe("");
  cleanup();
  await act(async () =>
    render(<AccountButton locale="pt" href="/pt/account/authentication" signedIn={Promise.resolve(true)} />),
  );
  expect(screen.queryByRole("link", { name: "Conta" })).toBeNull();
});
