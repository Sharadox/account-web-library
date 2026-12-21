// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AccountButton } from "@sharadox/account-web-library/account-button";

afterEach(cleanup);

test("signed out: the Sign In button, leading to the Authentication page", async () => {
  await act(async () =>
    render(<AccountButton locale="en" href="/en/authentication" signedIn={Promise.resolve(false)} />),
  );
  expect(screen.getByRole("link", { name: "Sign In" }).getAttribute("href")).toBe("/en/authentication");
  cleanup();
  await act(async () =>
    render(<AccountButton locale="pt" href="/pt/authentication" signedIn={Promise.resolve(false)} />),
  );
  expect(screen.getByRole("link", { name: "Iniciar Sessão" }).getAttribute("href")).toBe("/pt/authentication");
});

test("signed in, or not known yet: nothing", async () => {
  const { container } = render(
    <AccountButton locale="pt" href="/pt/authentication" signedIn={new Promise(() => {})} />,
  );
  expect(container.innerHTML).toBe("");
  cleanup();
  await act(async () =>
    render(<AccountButton locale="pt" href="/pt/authentication" signedIn={Promise.resolve(true)} />),
  );
  expect(screen.queryByRole("link", { name: "Iniciar Sessão" })).toBeNull();
});

const navigation = vi.hoisted(() => ({ path: "/en/services", search: "x=1" }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.path,
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

test("asked to, it leads back here after signing in: this page's whole address (path and query, no fragment)", async () => {
  history.replaceState(null, "", "/en/services?x=1#booking");
  await act(async () =>
    render(
      <AccountButton
        locale="en"
        href="https://development.account.luispiresdecor.com/en/authentication"
        signedIn={Promise.resolve(false)}
        returnHere
      />,
    ),
  );
  const here = `${location.origin}/en/services?x=1`;
  expect(screen.getByRole("link", { name: "Sign In" }).getAttribute("href")).toBe(
    `https://development.account.luispiresdecor.com/en/authentication?return=${encodeURIComponent(here)}`,
  );
  // A relative Authentication page keeps its own query, and the address follows the page as it changes.
  cleanup();
  navigation.path = "/en/portfolio";
  navigation.search = "";
  history.replaceState(null, "", "/en/portfolio");
  await act(async () =>
    render(<AccountButton locale="en" href="/en/authentication?add" signedIn={Promise.resolve(false)} returnHere />),
  );
  // On this same site, the way back is a path: it never depends on which host the page was reached by.
  expect(screen.getByRole("link", { name: "Sign In" }).getAttribute("href")).toBe(
    `/en/authentication?add=&return=${encodeURIComponent("/en/portfolio")}`,
  );
});

test("on the Authentication page itself, nothing to come back to: the plain address", async () => {
  navigation.path = "/en/authentication";
  navigation.search = "";
  history.replaceState(null, "", "/en/authentication");
  await act(async () =>
    render(<AccountButton locale="en" href="/en/authentication" signedIn={Promise.resolve(false)} returnHere />),
  );
  expect(screen.getByRole("link", { name: "Sign In" }).getAttribute("href")).toBe("/en/authentication");
});
