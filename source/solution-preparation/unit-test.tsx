// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CHALLENGE_RENEWAL_SECONDS } from "@sharadox/account-web-library/challenge-lifetime";
import { SOLUTIONS_READY, useSolutions } from "@sharadox/account-web-library/solution-preparation";

vi.mock("@sharadox/protection-web-library/proof-of-work-solver", () => ({
  solveChallenge: async ({ salt }: { salt: string }) => `nonce-${salt}`,
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

let next: () => Promise<{ challenge: { id: string }; nonce: string }>;
function Preparer({ challenge, ready }: { challenge: () => Promise<never>; ready?: number }) {
  next = useSolutions(challenge, ready === undefined ? undefined : { ready }) as typeof next;
  return null;
}

const counting = () => {
  let count = 0;
  return vi.fn(async () => {
    count += 1;
    return { id: String(count), salt: `salt-${count}`, difficulty: 1, expiresAt: 0, signature: "signed" };
  });
};
const take = async () => {
  let solution: Awaited<ReturnType<typeof next>> | undefined;
  await act(async () => {
    solution = await next();
  });
  return solution!;
};

test("several solutions are ready from the start; each counts once, and another starts at once", async () => {
  const challenge = counting();
  render(<Preparer challenge={challenge as never} />);
  expect(SOLUTIONS_READY).toBe(3);
  expect(challenge).toHaveBeenCalledTimes(3);
  expect(await take()).toEqual({ challenge: expect.objectContaining({ id: "1" }), nonce: "nonce-salt-1" });
  expect(challenge).toHaveBeenCalledTimes(4);
  expect((await take()).challenge.id).toBe("2");
  expect((await take()).challenge.id).toBe("3");
  expect((await take()).challenge.id).toBe("4");
});

test("a prepared solution is replaced before its challenge runs out, and nothing goes on once the page is left", async () => {
  const challenge = counting();
  const { unmount } = render(<Preparer challenge={challenge as never} ready={1} />);
  await act(async () => {});
  expect(challenge).toHaveBeenCalledOnce();
  await act(async () => vi.advanceTimersByTime(CHALLENGE_RENEWAL_SECONDS * 1000));
  expect(challenge).toHaveBeenCalledTimes(2);
  expect((await take()).challenge.id).toBe("2");
  // The one taken is no longer renewed; the next one is, on its own schedule.
  await act(async () => vi.advanceTimersByTime(CHALLENGE_RENEWAL_SECONDS * 1000));
  expect(challenge).toHaveBeenCalledTimes(4);
  unmount();
  await act(async () => vi.advanceTimersByTime(CHALLENGE_RENEWAL_SECONDS * 1000 * 2));
  expect(challenge).toHaveBeenCalledTimes(4);
});

test("a solution taken before its challenge arrives is never renewed", async () => {
  const arrivals: ((challenge: object) => void)[] = [];
  const challenge = vi.fn(() => new Promise((done) => arrivals.push(done)));
  render(<Preparer challenge={challenge as never} ready={1} />);
  let taken: ReturnType<typeof next> | undefined;
  act(() => {
    taken = next();
  });
  await act(async () => {
    arrivals.forEach((arrive, index) =>
      arrive({ id: String(index + 1), salt: "s", difficulty: 1, expiresAt: 0, signature: "signed" }),
    );
  });
  expect((await taken!).challenge.id).toBe("1");
  await act(async () => vi.advanceTimersByTime(CHALLENGE_RENEWAL_SECONDS * 1000));
  expect(challenge).toHaveBeenCalledTimes(3);
});

test("a challenge that fails fails only the step that uses it, and never troubles the page otherwise", async () => {
  const challenge = vi.fn(async () => {
    throw new Error("offline");
  });
  const { unmount } = render(<Preparer challenge={challenge as never} ready={2} />);
  let failure: unknown;
  await act(async () => {
    failure = await next().catch((error: unknown) => error);
  });
  expect(failure).toEqual(new Error("offline"));
  unmount();
});
