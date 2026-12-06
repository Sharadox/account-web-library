// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useSolutions } from "@sharadox/account-web-library/solution-preparation";

afterEach(cleanup);

let next: () => Promise<unknown>;
function Preparer({ challenge }: { challenge: () => Promise<never> }) {
  next = useSolutions(challenge);
  return null;
}

test("a solution is always being prepared: each one is used once, and the next starts at once", async () => {
  let count = 0;
  const challenge = vi.fn(async () => ({
    id: String(++count),
    salt: "salt",
    difficulty: 1,
    expiresAt: Date.now() + 60_000,
    signature: "signed",
  }));
  render(<Preparer challenge={challenge as never} />);
  expect(challenge).toHaveBeenCalledOnce();
  let first: { challenge: { id: string }; nonce: string } | undefined;
  await act(async () => {
    first = (await next()) as typeof first;
  });
  expect(first!.challenge.id).toBe("1");
  expect(typeof first!.nonce).toBe("string");
  expect(challenge).toHaveBeenCalledTimes(2);
  let second: typeof first;
  await act(async () => {
    second = (await next()) as typeof first;
  });
  expect(second!.challenge.id).toBe("2");
});
