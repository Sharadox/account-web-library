import type { ReturnAddressPlace, ReturnAddressRouter } from "@sharadox/account-web-library/return-address-go/type";

/**
 * Goes to a return address once signed in (or an account created or added): an address on this site through the
 * client router (the page swapped in place, then read again with the new session), and an address on another site
 * of the domain (an application, the main site) as a plain navigation from the start (`location.replace`), never
 * through the router, whose first try would fetch that site's page data across origins, refused by CORS. Like the
 * router's `replace`, the sign-in page leaves the history.
 *
 * @example
 * goToReturnAddress("https://application.example.com/en/job", useRouter()); // a plain navigation
 * goToReturnAddress("/en/data", useRouter()); // router.replace, then router.refresh
 */
export function goToReturnAddress(
  address: string,
  router: ReturnAddressRouter,
  place: ReturnAddressPlace = globalThis.location,
): void {
  const here = new URL(place.href);
  if (new URL(address, here).origin !== here.origin) return place.replace(address);
  router.replace(address);
  router.refresh();
}
