"use client";
import { Suspense, use, useCallback, useMemo, useSyncExternalStore, type ReactNode } from "react";
import {
  accountAddPath,
  accountAuthenticationPath,
  accountSectionPath,
} from "@sharadox/account-web-library/account-area";
import { useRouter } from "next/navigation";
import { AccountButton } from "@sharadox/account-web-library/account-button";
import { AccountMenu, AccountMenuWaiting } from "@sharadox/account-web-library/account-menu";
import { CommunicationBell } from "@sharadox/account-web-library/communication-bell";
import { usePageAddress } from "@sharadox/account-web-library/page-address";
import type { BellPage } from "@sharadox/account-web-library/communication-bell/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";
import type {
  RemoteAccountBarProperties,
  RemoteAccountProperties,
  RemoteAccountState,
} from "@sharadox/account-web-library/remote-account/type";

/**
 * The account site's addresses for another site of its domain (its `/api/session/…` routes), which read and change
 * the browser's own session through its cookies: `read` (GET, `RemoteAccountState`), `communicationList` (GET,
 * `BellPage`), and the changes (POST, a JSON body sent as plain text so the browser asks no preflight):
 * `accountSwitch` (`{ account }`), `signOut` (`{ account }`, every account when empty), `communicationRead`
 * (`{ ids? }`) and `communicationDelete` (`{ id }`), each answering a `ScreenAnswer`. The account site lets only its
 * domain's sites on the same environment read them (CORS), and refuses changes from any other origin.
 */
export const REMOTE_ACCOUNT_PATH = {
  read: "/api/session/read",
  accountSwitch: "/api/session/account/switch",
  signOut: "/api/session/sign-out",
  communicationList: "/api/session/communication/list",
  communicationRead: "/api/session/communication/read",
  communicationDelete: "/api/session/communication/delete",
} as const;

const SIGNED_OUT: RemoteAccountState = { accounts: null, unread: 0 };
const FAILED: ScreenAnswer = { reason: "failed" };

/** One account site's answer for this browser, shared by every piece that shows it. */
interface Store {
  state: Promise<RemoteAccountState>;
  listeners: Set<() => void>;
}
const stores = new Map<string, Store>();

/** Asks the account site, with this browser's cookies, never from a cache; anything but an answer reads as `otherwise`. */
async function ask<Answer>(url: string, otherwise: Answer, init?: RequestInit): Promise<Answer> {
  try {
    const response = await fetch(url, { ...init, credentials: "include", ...(init ? {} : { cache: "no-store" }) });
    return response.ok ? ((await response.json()) as Answer) : otherwise;
  } catch {
    return otherwise;
  }
}

/** A change, as a simple request (a plain text body: no preflight, which a protected deployment would refuse). */
const send = (address: string, path: string, body: unknown) =>
  ask<ScreenAnswer>(`${address}${path}`, FAILED, { method: "POST", body: JSON.stringify(body) });

const read = (address: string) => ask(`${address}${REMOTE_ACCOUNT_PATH.read}`, SIGNED_OUT);

function storeOf(address: string): Store {
  let store = stores.get(address);
  if (!store) {
    store = { state: read(address), listeners: new Set() };
    stores.set(address, store);
  }
  return store;
}

/** Reads the account site's answer again (after a change), for every piece showing it. */
function readAgain(address: string): Promise<RemoteAccountState> {
  const store = storeOf(address);
  store.state = read(address);
  for (const listener of store.listeners) listener();
  return store.state;
}

/**
 * The account site's answer for this browser, on its way; null on the server and while hydrating (nothing is asked
 * there), so a server render shows the waiting state at once and ends, and the browser's first render matches it.
 */
function useRemoteState(address: string): Promise<RemoteAccountState> | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      const { listeners } = storeOf(address);
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    [address],
  );
  return useSyncExternalStore(
    subscribe,
    () => storeOf(address).state,
    () => null,
  );
}

/**
 * The Sign In button for another site of the account site's domain (the company's main site): shown while nobody is
 * signed in on this browser, leading to the account site's Authentication page, which brings the person back to this
 * exact page afterwards.
 *
 * @example
 * <RemoteAccountButton locale="en" address="https://account.example.com" />
 */
export function RemoteAccountButton({ locale, address }: RemoteAccountProperties) {
  const state = useRemoteState(address);
  const signedIn = useMemo(() => state?.then(({ accounts }) => accounts !== null), [state]);
  // Nothing shows until it is known whether anyone is signed in.
  if (!signedIn) return null;
  return (
    <AccountButton
      locale={locale}
      href={`${address}${accountAuthenticationPath(locale)}`}
      signedIn={signedIn}
      returnHere
    />
  );
}

/** Its children only once someone is known to be signed in. */
function WhenSignedIn({ state, children }: { state: Promise<RemoteAccountState>; children: ReactNode }) {
  return use(state).accounts ? children : null;
}

/** The bell and the Avatar's menu, once the page's address is known (Add Account comes back to it). */
function Bar({ locale, address, words, state }: RemoteAccountBarProperties & { state: Promise<RemoteAccountState> }) {
  const here = usePageAddress();
  const router = useRouter();
  const accounts = useMemo(() => state.then((answer) => answer.accounts), [state]);
  const unread = useMemo(() => state.then((answer) => answer.unread), [state]);
  const load = useCallback(
    () => ask<BellPage>(`${address}${REMOTE_ACCOUNT_PATH.communicationList}`, { communications: [], unread: 0 }),
    [address],
  );
  const change = (path: string) => async (form: FormData) => {
    await send(address, path, { account: String(form.get("account")) });
    await readAgain(address);
    // The page was drawn for the account before: read it again (dropping the pages the browser keeps), so nothing of
    // that account stays on this site's screens.
    router.refresh();
  };
  return (
    <>
      <Suspense fallback={null}>
        <WhenSignedIn state={state}>
          <CommunicationBell
            locale={locale}
            unread={unread}
            words={words}
            load={load}
            markRead={(ids) => send(address, REMOTE_ACCOUNT_PATH.communicationRead, { ids })}
            deleteCommunication={(id) => send(address, REMOTE_ACCOUNT_PATH.communicationDelete, { id })}
            inboxHref={`${address}${accountSectionPath(locale, "communications", "inbox")}`}
          />
        </WhenSignedIn>
      </Suspense>
      <AccountMenu
        locale={locale}
        accounts={accounts}
        words={words}
        settingsHref={`${address}${accountSectionPath(locale, "profile")}`}
        addAccountHref={`${address}${accountAddPath(locale, here)}`}
        switchAccount={change(REMOTE_ACCOUNT_PATH.accountSwitch)}
        signOut={change(REMOTE_ACCOUNT_PATH.signOut)}
      />
    </>
  );
}

/**
 * The bell and the Avatar with its menu for another site of the account site's domain (the company's main site),
 * exactly as on the account site, while someone is signed in on this browser: read from the account site through the
 * browser's own cookies (one sign-in for the whole domain), and every change (switching accounts, signing out,
 * reading or deleting a Communication) sent to it. Links lead to the account site; Add Account comes back here.
 * Signing out or switching accounts reads this site's page again (`router.refresh()`, which also drops the pages
 * the browser keeps), so what the page showed for the account before never stays on screen.
 *
 * @example
 * <RemoteAccountBar locale="en" address="https://account.example.com" words={words} />
 */
export function RemoteAccountBar(properties: RemoteAccountBarProperties) {
  const state = useRemoteState(properties.address);
  // Not asked yet (the server, hydration): the Avatar's waiting circle, and no bell.
  if (!state) return <AccountMenuWaiting locale={properties.locale} />;
  return (
    <Suspense fallback={null}>
      <Bar {...properties} state={state} />
    </Suspense>
  );
}
