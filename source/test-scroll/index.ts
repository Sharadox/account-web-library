import { vi } from "vitest";

/**
 * For component tests: a stand-in for the browser's IntersectionObserver whose `reveal` scrolls every watched mark
 * into view (a paged list's end asks for its next page). Undo with `vi.unstubAllGlobals()`.
 *
 * @example
 * const scroll = stubScroll();
 * await act(async () => scroll.reveal());
 */
export function stubScroll(): { reveal: () => void } {
  const watching = new Set<(entries: { isIntersecting: boolean }[]) => void>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private readonly callback: (entries: { isIntersecting: boolean }[]) => void;
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        this.callback = callback;
      }
      observe() {
        watching.add(this.callback);
      }
      disconnect() {
        watching.delete(this.callback);
      }
    },
  );
  return { reveal: () => [...watching].forEach((callback) => callback([{ isIntersecting: true }])) };
}
