"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { goToReturnAddress } from "@sharadox/account-web-library/return-address-go";
import type { ReturnAddressJumpProperties } from "@sharadox/account-web-library/return-address-jump/type";

/**
 * Sends someone already signed in on at once, from the sign-in page to its return address (`goToReturnAddress`:
 * another site of the domain as a plain navigation, never the client router's fetch across origins; this site's own
 * page through the router). Draws nothing. A site's sign-in page renders it in place of a `redirect()`, which, inside
 * a `Suspense`, the browser's router would follow across origins.
 *
 * @example
 * if (await readSignedIn()) return <ReturnAddressJump address={returnAddress} />;
 */
export function ReturnAddressJump({ address }: ReturnAddressJumpProperties) {
  const router = useRouter();
  useEffect(() => goToReturnAddress(address, router), [address, router]);
  return null;
}
