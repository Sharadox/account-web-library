"use client";
import { useCallback, useEffect, useRef } from "react";
import { solveChallenge } from "@sharadox/protection-web-library/proof-of-work-solver";
import type { Challenge, Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import { CHALLENGE_RENEWAL_SECONDS } from "@sharadox/account-web-library/challenge-lifetime";

/**
 * How many solutions `useSolutions` keeps ready: enough for the steps that follow each other at once (a method proven,
 * then the completion) and for the live Identifier checks, so nobody waits for the work.
 *
 * @example
 * const nextSolution = useSolutions(challenge, { ready: SOLUTIONS_READY });
 */
export const SOLUTIONS_READY = 3;

/** One solution on its way or ready, and when it is replaced. */
interface Prepared {
  solution: Promise<Solution>;
  renewal?: ReturnType<typeof setTimeout>;
}

/** What shows a person is there: the first of these on the page starts the work (a click alone, too: assistive
 * technologies may send one without a pointer or a key). */
const PRESENCE = ["pointerdown", "keydown", "focusin", "touchstart", "click"] as const;

/**
 * Proof-of-work solutions prepared in the background, invisibly, from the person's first touch, click, key or focus on the
 * page (or the first step asking for one, whichever comes first), never while the page loads: each challenge is a
 * server action, which wakes the form's bot check, and the work keeps the processor busy, so a page that only loads
 * stays light and fast. From then on `ready` of them at all times,
 * each used once (the next starts at once) and replaced with a fresh one before its challenge could run out
 * (`CHALLENGE_RENEWAL_SECONDS`), so every Authentication step sends one without waiting, however long the page stays
 * open. `challenge` is the site's server action around `issueChallenge`: each call gives a new challenge. A
 * challenge that fails fails only the step that uses it.
 *
 * @example
 * const nextSolution = useSolutions(challenge);
 * await requestCode({ ticket, reference, solution: await nextSolution() });
 */
export function useSolutions(
  challenge: () => Promise<Challenge>,
  { ready = SOLUTIONS_READY }: { ready?: number } = {},
): () => Promise<Solution> {
  const pool = useRef<Prepared[]>([]);
  const started = useRef(false);
  const prepare = useCallback(
    function prepareOne() {
      const prepared = {} as Prepared;
      prepared.solution = challenge().then(async (issued) => {
        if (pool.current.includes(prepared))
          prepared.renewal = setTimeout(() => {
            pool.current = pool.current.filter((other) => other !== prepared);
            prepareOne();
          }, CHALLENGE_RENEWAL_SECONDS * 1000);
        return { challenge: issued, nonce: await solveChallenge(issued) };
      });
      // A failure belongs to the step that uses this solution, never to the page.
      prepared.solution.catch(() => {});
      pool.current.push(prepared);
    },
    [challenge],
  );
  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    for (let count = 0; count < ready; count += 1) prepare();
  }, [prepare, ready]);
  useEffect(() => {
    for (const type of PRESENCE) document.addEventListener(type, start, { capture: true, passive: true, once: true });
    return () => {
      for (const type of PRESENCE) document.removeEventListener(type, start, { capture: true });
      for (const prepared of pool.current) clearTimeout(prepared.renewal);
      pool.current = [];
      started.current = false;
    };
  }, [start]);
  return useCallback(() => {
    start();
    const prepared = pool.current.shift()!;
    clearTimeout(prepared.renewal);
    prepare();
    return prepared.solution;
  }, [prepare, start]);
}
