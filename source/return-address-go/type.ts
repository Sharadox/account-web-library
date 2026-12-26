/** What `goToReturnAddress` needs of Next.js's client router (`useRouter()`). */
export interface ReturnAddressRouter {
  replace: (href: string) => void;
  refresh: () => void;
}

/** What `goToReturnAddress` needs of the page's location (`window.location`). */
export type ReturnAddressPlace = Pick<Location, "href" | "replace">;
