"use client";
import { Suspense, use } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { usePageAddress } from "@sharadox/account-web-library/page-address";
import type { AccountButtonProperties } from "@sharadox/account-web-library/account-button/type";

/**
 * The Authentication page's address with `return` set to `here`, a page's whole address: only its path and query when
 * the Authentication page is on the same site (it then never depends on the host the page was reached by), whole
 * when it is on another one. The address comes back as it was given, absolute or relative. On the Authentication page itself, `href` as it is.
 *
 * @example
 * withReturn("https://account.example.com/en/authentication", "https://example.com/en/services"); // "…?return=https%3A%2F%2Fexample.com%2Fen%2Fservices"
 * withReturn("/en/authentication", "https://account.example.com/en/rules"); // "/en/authentication?return=%2Fen%2Frules"
 */
export function withReturn(href: string, here: string): string {
  const page = new URL(here);
  const url = new URL(href, page);
  const relative = url.origin === page.origin;
  // Already on the page it leads to: nothing to come back to.
  if (relative && url.pathname === page.pathname) return href;
  url.searchParams.set("return", relative ? `${page.pathname}${page.search}` : here);
  return URL.canParse(href) ? url.href : `${url.pathname}${url.search}${url.hash}`;
}

/** The button once it is known whether anyone is signed in. */
function KnownButton({ locale, href, signedIn, here }: AccountButtonProperties & { here?: string }) {
  if (use(signedIn)) return null;
  return (
    <Button href={here ? withReturn(href, here) : href} look="secondary" icon="user" arrow={false}>
      {say(ACCOUNT_WORDS.account.signIn, locale)}
    </Button>
  );
}

/** The button that leads back to this page after signing in. */
function ReturningButton(properties: AccountButtonProperties) {
  return <KnownButton {...properties} here={usePageAddress()} />;
}

/**
 * The "Sign In" button ("Iniciar Sessão") for the site's bar, placed before its main action button: shown only while no Access is held
 * on this browser, leading to the Authentication page (signed in, the Avatar's `AccountMenu` takes its place, to the
 * right of the main action button). Nothing shows until it is known. With `returnHere`, the Authentication page
 * comes back to this exact page (path and query) afterwards, on whichever of the domain's sites it is.
 *
 * @example
 * <AccountButton locale="en" href="https://account.example.com/en/authentication" signedIn={isSignedIn()} returnHere />
 */
export function AccountButton(properties: AccountButtonProperties) {
  return (
    <Suspense fallback={null}>
      {properties.returnHere ? <ReturningButton {...properties} /> : <KnownButton {...properties} />}
    </Suspense>
  );
}
