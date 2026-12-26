"use client";
import { useEffect, useState } from "react";

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * Seconds as a clock shows them: `1:05`, `1:02:05` past an hour, `1d 01:01:01` past a day.
 *
 * @example
 * formatClock(65); // "1:05"
 */
export function formatClock(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const rest = seconds % 60;
  if (days > 0) return `${days}d ${pad(hours)}:${pad(minutes)}:${pad(rest)}`;
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(rest)}`;
  return `${minutes}:${pad(rest)}`;
}

/** The whole seconds from `now` until `until` (rounded up), never below zero. */
const secondsLeft = (until: string, now: number) => Math.max(0, Math.ceil((Date.parse(until) - now) / 1_000));

/**
 * The seconds left until a moment (an ISO date), ticking every second down to zero; undefined without one. Codes'
 * expiry, the wait before a new code, and the end of a Ban all count down with it.
 *
 * @example
 * const left = useCountdown(method.expiresAt); // 599, 598, …
 */
export function useCountdown(until: string | undefined): number | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === undefined) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [until]);
  return until === undefined ? undefined : secondsLeft(until, now);
}
