// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { formatClock, useCountdown } from "@sharadox/account-web-library/account-countdown";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Left({ until }: { until?: string }) {
  const left = useCountdown(until);
  return <p>{left === undefined ? "none" : formatClock(left)}</p>;
}

test("a clock: minutes and seconds, or days and hours beyond a day", () => {
  expect(formatClock(65)).toBe("1:05");
  expect(formatClock(0)).toBe("0:00");
  expect(formatClock(3_725)).toBe("1:02:05");
  expect(formatClock(90_061)).toBe("1d 01:01:01");
});

test("counts the seconds down to a moment, every second, and stops at zero", () => {
  vi.useFakeTimers({ now: new Date("2026-12-06T10:00:00.000Z") });
  const { rerender } = render(<Left until="2026-12-06T10:00:02.500Z" />);
  expect(screen.getByText("0:03")).toBeTruthy();
  act(() => vi.advanceTimersByTime(1_000));
  expect(screen.getByText("0:02")).toBeTruthy();
  act(() => vi.advanceTimersByTime(5_000));
  expect(screen.getByText("0:00")).toBeTruthy();
  rerender(<Left />);
  expect(screen.getByText("none")).toBeTruthy();
});
