// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CHALLENGE_RENEWAL_SECONDS } from "@sharadox/account-web-library/challenge-lifetime";
import { SOLUTIONS_READY, useSolutions } from "@sharadox/account-web-library/solution-prepare";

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

const touch = (type = "pointerdown") => act(() => void document.dispatchEvent(new Event(type, { bubbles: true })));

test.each(["pointerdown", "keydown", "focusin", "touchstart", "click"])(
  "nothing is asked for while the page loads; several solutions get ready from the first %s, once",
  async (type) => {
    const challenge = counting();
    render(<Preparer challenge={challenge as never} />);
    await act(async () => vi.advanceTimersByTime(60_000));
    // The page loads alone: no challenge (whose server action wakes the bot check) and no work on the processor.
    expect(challenge).not.toHaveBeenCalled();
    touch(type);
    expect(challenge).toHaveBeenCalledTimes(3);
    touch(type);
    touch("keydown");
    expect(challenge).toHaveBeenCalledTimes(3);
  },
);

test("a step that asks before anyone touched the page starts the work itself", async () => {
  const challenge = counting();
  render(<Preparer challenge={challenge as never} />);
  expect((await take()).challenge.id).toBe("1");
  expect(challenge).toHaveBeenCalledTimes(4);
  touch();
  expect(challenge).toHaveBeenCalledTimes(4);
});

test("several solutions are ready once started; each counts once, and another starts at once", async () => {
  const challenge = counting();
  render(<Preparer challenge={challenge as never} />);
  touch();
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
  touch();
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
  touch();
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

test("once the page is left, a touch starts nothing", async () => {
  const challenge = counting();
  const { unmount } = render(<Preparer challenge={challenge as never} />);
  unmount();
  touch();
  expect(challenge).not.toHaveBeenCalled();
});
