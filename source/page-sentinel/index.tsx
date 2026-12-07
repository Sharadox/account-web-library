"use client";
import { useEffect, useRef } from "react";
import type { PageSentinelProperties } from "@sharadox/account-web-library/page-sentinel/type";

/**
 * An invisible mark at the end of a paged list: once it scrolls within 400 px of the screen it asks for the next
 * page (`onVisible`). Where the browser can't watch the scrolling, it asks at once.
 *
 * @example
 * {nextCursor && <PageSentinel onVisible={loadNextPage} />}
 */
export function PageSentinel({ onVisible }: PageSentinelProperties) {
  const mark = useRef<HTMLDivElement>(null);
  const latest = useRef(onVisible);
  latest.current = onVisible;
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      latest.current();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) latest.current();
      },
      { rootMargin: "400px" },
    );
    observer.observe(mark.current!);
    return () => observer.disconnect();
  }, []);
  return <div ref={mark} aria-hidden="true" />;
}
