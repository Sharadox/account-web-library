import { afterEach, expect, test, vi } from "vitest";
import { stubScroll } from "@sharadox/account-web-library/test-scroll";

afterEach(() => vi.unstubAllGlobals());

test("reveals every watched mark, and none once it stops watching", () => {
  const scroll = stubScroll();
  const seen = vi.fn();
  const observer = new IntersectionObserver(seen);
  observer.observe(null as unknown as Element);
  scroll.reveal();
  expect(seen).toHaveBeenCalledWith([{ isIntersecting: true }]);
  observer.disconnect();
  scroll.reveal();
  expect(seen).toHaveBeenCalledTimes(1);
});
