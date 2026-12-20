"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * This page's whole address without its fragment (`https://example.com/en/services?x=1`), once in the browser
 * (undefined while rendering on the server and before the first effect); it follows the page as it changes. For a
 * `return` address that brings someone back here. Inside a `Suspense` (it reads the query).
 *
 * @example
 * const here = usePageAddress();
 */
export function usePageAddress(): string | undefined {
  const path = usePathname();
  const search = useSearchParams().toString();
  const [here, setHere] = useState<string>();
  useEffect(() => setHere(`${location.origin}${location.pathname}${location.search}`), [path, search]);
  return here;
}
