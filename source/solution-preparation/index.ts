"use client";
import { useCallback, useEffect, useRef } from "react";
import { solveChallenge } from "@sharadox/protection-web-library/proof-of-work-solver";
import type { Challenge, Solution } from "@sharadox/protection-web-library/proof-of-work/type";

/**
 * Proof-of-work solutions prepared in the background, invisibly: one is always being worked on, and each counts
 * once, so sending a code never waits for the work. `challenge` is the site's server action around `issueChallenge`.
 *
 * @example
 * const nextSolution = useSolutions(challenge);
 * await requestCode({ ticket, reference, solution: await nextSolution() });
 */
export function useSolutions(challenge: () => Promise<Challenge>): () => Promise<Solution> {
  const prepared = useRef<Promise<Solution>>(null);
  const prepare = useCallback(() => {
    prepared.current = challenge().then(async (issued) => ({ challenge: issued, nonce: await solveChallenge(issued) }));
  }, [challenge]);
  useEffect(prepare, [prepare]);
  return useCallback(() => {
    const solution = prepared.current!;
    prepare();
    return solution;
  }, [prepare]);
}
