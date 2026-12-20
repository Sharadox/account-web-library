"use client";
import { Suspense, use } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { usePageAddress } from "@sharadox/account-web-library/page-address";
import type { AccountButtonProperties } from "@sharadox/account-web-library/account-button/type";

/** Any origin, to read and write an address that may be relative. */
const BASE = "https://relative.invalid";

/**
 * The Authentication page's address with `return` set to `here` (kept absolute, or relative, as it was given).
 *
 * @example
 * withReturn("/en/authentication", "https://example.com/en/services"); // "/en/authentication?return=https%3A%2F%2F…"
 */
export function withReturn(href: string, here: string): string {
  const url = new URL(href, BASE);
  url.searchParams.set("return", here);
  return url.origin === BASE ? `${url.pathname}${url.search}${url.hash}` : url.href;
}

/** The button once it is known whether anyone is signed in. */
function KnownButton({ locale, href, signedIn, here }: AccountButtonProperties & { here?: string }) {
  if (use(signedIn)) return null;
  return (
    <Button href={here ? withReturn(href, here) : href} look="secondary" icon="user" arrow={false}>
      {say(ACCOUNT_WORDS.menu.account, locale)}
    </Button>
  );
}

/** The button that leads back to this page after signing in. */
function ReturningButton(properties: AccountButtonProperties) {
  return <KnownButton {...properties} here={usePageAddress()} />;
}

/**
 * The "Account" button for the site's bar, placed before its main action button: shown only while no Access is held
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
