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

/**
 * Proof-of-work solutions prepared in the background, invisibly, from the page's load: `ready` of them at all times,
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
  useEffect(() => {
    for (let count = 0; count < ready; count += 1) prepare();
    return () => {
      for (const prepared of pool.current) clearTimeout(prepared.renewal);
      pool.current = [];
    };
  }, [prepare, ready]);
  return useCallback(() => {
    const prepared = pool.current.shift()!;
    clearTimeout(prepared.renewal);
    prepare();
    return prepared.solution;
  }, [prepare]);
}
