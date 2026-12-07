// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PageSentinel } from "@sharadox/account-web-library/page-sentinel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("asks for the next page once it scrolls near the screen, and stops watching when it goes", () => {
  let seen: (entries: { isIntersecting: boolean }[]) => void = () => {};
  const disconnect = vi.fn();
  const observe = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof seen, options: { rootMargin: string }) {
        seen = callback;
        expect(options.rootMargin).toBe("400px");
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
  const onVisible = vi.fn();
  const { container, unmount } = render(<PageSentinel onVisible={onVisible} />);
  expect(observe).toHaveBeenCalledWith(container.firstChild);
  expect((container.firstChild as HTMLElement).getAttribute("aria-hidden")).toBe("true");
  seen([{ isIntersecting: false }]);
  expect(onVisible).not.toHaveBeenCalled();
  seen([{ isIntersecting: true }]);
  expect(onVisible).toHaveBeenCalledTimes(1);
  unmount();
  expect(disconnect).toHaveBeenCalled();
});

test("without a way to watch the scrolling, it asks at once", () => {
  vi.stubGlobal("IntersectionObserver", undefined);
  const onVisible = vi.fn();
  render(<PageSentinel onVisible={onVisible} />);
  expect(onVisible).toHaveBeenCalledTimes(1);
});
