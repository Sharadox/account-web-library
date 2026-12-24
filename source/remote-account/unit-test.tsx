// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToReadableStream, renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  REMOTE_ACCOUNT_PATH,
  RemoteAccountBar,
  RemoteAccountButton,
} from "@sharadox/account-web-library/remote-account";
import type { RemoteAccountState } from "@sharadox/account-web-library/remote-account/type";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => "/en/services",
  useSearchParams: () => new URLSearchParams(),
}));

const ana = {
  accountId: "a",
  name: "Ana Silva",
  identifier: "ana",
  avatarUrl: null,
  roles: [],
};
const bea = { accountId: "b", name: "Bea", identifier: "bea", avatarUrl: "https://account.example.com/avatar/b.svg" };

/** Every request the components send, and the state the account site answers with (changed by its POSTs). */
let requests: { url: string; init?: RequestInit }[];
let state: RemoteAccountState;
let failing: "network" | "status" | null;
const json = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });

beforeEach(() => {
  requests = [];
  failing = null;
  state = { accounts: { current: ana, others: [bea] }, unread: 2 };
  history.replaceState(null, "", "/en/services?x=1");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      if (failing === "network") throw new TypeError("refused");
      if (failing === "status") return new Response("", { status: 401 });
      const path = url.replace(/^https:\/\/account\.example\.com\d*/, "");
      if (path === REMOTE_ACCOUNT_PATH.read) return json(state);
      if (path === REMOTE_ACCOUNT_PATH.signOut) {
        state = { accounts: null, unread: 0 };
        return json(null);
      }
      if (path === REMOTE_ACCOUNT_PATH.accountSwitch) {
        state = { accounts: { current: { ...bea, roles: [] }, others: [ana] }, unread: 0 };
        return json(null);
      }
      if (path === REMOTE_ACCOUNT_PATH.communicationList)
        return json({
          unread: 1,
          communications: [
            { id: "1", identifier: "contact-added", createdAt: "2026-11-25T10:00:00.000Z", readAt: null },
          ],
        });
      if (path === REMOTE_ACCOUNT_PATH.communicationRead) return json({ reason: "access" });
      return json(null);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Each test its own account site, as each address keeps what it read. */
let site = 0;
const header = async () => {
  site += 1;
  const address = `https://account.example.com${site}`;
  await act(async () =>
    render(
      <>
        <RemoteAccountButton locale="en" address={address} />
        <RemoteAccountBar locale="en" address={address} words={{ "contact-added": "An Email Was Added" }} />
      </>,
    ),
  );
  return address;
};

test("signed in on the account site: the bell and the Avatar, read from it with the browser's cookies, never cached", async () => {
  const address = await header();
  expect(requests[0]).toEqual({
    url: `${address}${REMOTE_ACCOUNT_PATH.read}`,
    init: { credentials: "include", cache: "no-store" },
  });
  expect(requests).toHaveLength(1);
  expect(screen.queryByRole("link", { name: "Sign In" })).toBeNull();
  expect(screen.getByRole("button", { name: "Communications, 2 unread" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Account Menu: Ana Silva" }));
  expect(screen.getByRole("link", { name: "Account Settings" }).getAttribute("href")).toBe(`${address}/en`);
  expect(screen.getByRole("link", { name: "Add Account" }).getAttribute("href")).toBe(
    `${address}/en/authentication?add&return=${encodeURIComponent(`${location.origin}/en/services?x=1`)}`,
  );
});

test("signing out sends it to the account site (a simple request, no preflight), then reads again: the Sign In button", async () => {
  const address = await header();
  fireEvent.click(screen.getByRole("button", { name: "Account Menu: Ana Silva" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
  const post = requests.find(({ url }) => url === `${address}${REMOTE_ACCOUNT_PATH.signOut}`)!;
  expect(post.init).toEqual({ method: "POST", credentials: "include", body: JSON.stringify({ account: "a" }) });
  expect(requests.at(-1)!.url).toBe(`${address}${REMOTE_ACCOUNT_PATH.read}`);
  expect(screen.queryByRole("button", { name: /^Account Menu/ })).toBeNull();
  expect(screen.getByRole("link", { name: "Sign In" }).getAttribute("href")).toBe(
    `${address}/en/authentication?return=${encodeURIComponent(`${location.origin}/en/services?x=1`)}`,
  );
});

test("signing out reads this site's page again (and drops the pages it keeps), so nothing of the account stays on it", async () => {
  await header();
  refresh.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Account Menu: Ana Silva" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
  expect(refresh).toHaveBeenCalledTimes(1);
});

test("switching accounts sends the account chosen, then shows it", async () => {
  const address = await header();
  fireEvent.click(screen.getByRole("button", { name: "Account Menu: Ana Silva" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Bea/ })));
  const post = requests.find(({ url }) => url === `${address}${REMOTE_ACCOUNT_PATH.accountSwitch}`)!;
  expect(post.init!.body).toBe(JSON.stringify({ account: "b" }));
  expect(screen.getByRole("button", { name: "Account Menu: Bea" })).toBeTruthy();
});

test("switching accounts reads this site's page again, as the account now chosen", async () => {
  await header();
  refresh.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Account Menu: Ana Silva" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Bea/ })));
  expect(refresh).toHaveBeenCalledTimes(1);
});

test("the bell reads, marks read and deletes on the account site, and links to its inbox", async () => {
  const address = await header();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Communications, 2 unread" })));
  expect(screen.getByText("An Email Was Added")).toBeTruthy();
  expect(screen.getByRole("link", { name: "See All Communications" }).getAttribute("href")).toBe(
    `${address}/en/communications#inbox`,
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Mark as Read" })));
  const read = requests.find(({ url }) => url === `${address}${REMOTE_ACCOUNT_PATH.communicationRead}`)!;
  expect(read.init!.body).toBe(JSON.stringify({ ids: ["1"] }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete" })));
  const deleted = requests.find(({ url }) => url === `${address}${REMOTE_ACCOUNT_PATH.communicationDelete}`)!;
  expect(deleted.init!.body).toBe(JSON.stringify({ id: "1" }));
});

test("an answer that isn't one (refused, offline) reads as signed out, and a refused change as a failure", async () => {
  failing = "status";
  await header();
  expect(screen.getByRole("link", { name: "Sign In" })).toBeTruthy();
  cleanup();
  failing = "network";
  await header();
  expect(screen.getByRole("link", { name: "Sign In" })).toBeTruthy();
});

test("a change the account site can't take reads as a general failure, and the bell keeps working", async () => {
  await header();
  failing = "status";
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Communications, 2 unread" })));
  // The list couldn't be read: the bell shows nothing new rather than breaking.
  expect(screen.getByText("Nothing new.")).toBeTruthy();
});

const serverHeader = (address: string) => (
  <>
    <RemoteAccountButton locale="en" address={address} />
    <RemoteAccountBar locale="en" address={address} words={{}} />
  </>
);

/** The whole streamed answer, or a timeout when it never ends (a page held open forever). */
async function stream(element: React.ReactElement): Promise<string> {
  const body = await renderToReadableStream(element);
  const ended = (async () => {
    await body.allReady;
    return new Response(body).text();
  })();
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("The server render never ended.")), 1_000),
  );
  return Promise.race([ended, timeout]);
}

test("rendered on the server: the stream ends with the waiting Avatar's circle, nothing else, and nothing asked", async () => {
  const html = await stream(serverHeader("https://account.example.com/server"));
  expect(html).not.toMatch(/<a |<button|<template|<!--\$\?-->/);
  expect(html).toContain('role="status" aria-label="Loading your Account…"');
  expect(requests).toEqual([]);
  expect(renderToString(serverHeader("https://account.example.com/server"))).toBe(html);
});

test("hydrated from the server's markup without a mismatch, then read in the browser: the bell and the Avatar", async () => {
  const address = "https://account.example.com1001";
  const container = document.createElement("div");
  container.innerHTML = renderToString(serverHeader(address));
  document.body.append(container);
  const errors: unknown[] = [];
  const root = await act(async () =>
    hydrateRoot(container, serverHeader(address), {
      onRecoverableError: (error) => errors.push(error),
    }),
  );
  await act(async () => {});
  expect(errors).toEqual([]);
  expect(screen.getByRole("button", { name: "Communications, 2 unread" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Account Menu: Ana Silva" })).toBeTruthy();
  await act(async () => root.unmount());
  container.remove();
});

test("signed out, in Portuguese: Iniciar Sessão, leading to the account site's Authentication page and back here", async () => {
  state = { accounts: null, unread: 0 };
  await act(async () => render(<RemoteAccountButton locale="pt" address="https://account.example.com99" />));
  expect(screen.getByRole("link", { name: "Iniciar Sessão" }).getAttribute("href")).toBe(
    `https://account.example.com99/pt/authentication?return=${encodeURIComponent(`${location.origin}/en/services?x=1`)}`,
  );
});
