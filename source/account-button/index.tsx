"use client";
import { Suspense, use } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountButtonProperties } from "@sharadox/account-web-library/account-button/type";

/** The button once it is known whether anyone is signed in. */
function KnownButton({ locale, href, signedIn }: AccountButtonProperties) {
  if (use(signedIn)) return null;
  return (
    <Button href={href} look="secondary" icon="user" arrow={false}>
      {say(ACCOUNT_WORDS.menu.account, locale)}
    </Button>
  );
}

/**
 * The "Account" button for the site's bar, placed before its main action button: shown only while no Access is held
 * on this browser, leading to the Authentication page (signed in, the Avatar's `AccountMenu` takes its place, to the
 * right of the main action button). Nothing shows until it is known.
 *
 * @example
 * <AccountButton locale="en" href={accountAuthenticationPath("en", "/en")} signedIn={isSignedIn()} />
 */
export function AccountButton(properties: AccountButtonProperties) {
  return (
    <Suspense fallback={null}>
      <KnownButton {...properties} />
    </Suspense>
  );
}
