import { afterEach, beforeEach, expect, test } from "vitest";
import { checkProofOfWork } from "@sharadox/account-web-library/proof-of-work-check";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("a solved challenge counts once; a missing, malformed, forged or expired one never", async () => {
  const solution = await createTestSolution(test_.server, 0);
  expect(await checkProofOfWork(test_.server, { solution, now: 0 })).toBe(true);
  expect(await checkProofOfWork(test_.server, { solution, now: 1 })).toBe(false);
  for (const broken of [undefined, null, "solution", {}, { challenge: null, nonce: "0" }])
    expect(await checkProofOfWork(test_.server, { solution: broken as never, now: 0 })).toBe(false);
  const forged = await createTestSolution(test_.server, 0);
  forged.challenge.difficulty = 0;
  expect(await checkProofOfWork(test_.server, { solution: forged, now: 0 })).toBe(false);
  expect(
    await checkProofOfWork(test_.server, { solution: await createTestSolution(test_.server, 0), now: 400_000 }),
  ).toBe(false);
  expect(await checkProofOfWork(test_.server, { solution: await createTestSolution(test_.server) })).toBe(true);
});
