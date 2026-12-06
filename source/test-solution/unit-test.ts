import { expect, test } from "vitest";
import { verifySolution } from "@sharadox/protection-web-library/proof-of-work";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";
import { TEST_SECRET } from "@sharadox/account-web-library/test-server";

test("a solved proof of work for a test server", async () => {
  const server = { secret: TEST_SECRET, limits: { difficulty: 1 } } as Parameters<typeof createTestSolution>[0];
  const solution = await createTestSolution(server, 0);
  expect(verifySolution(solution, { secret: deriveSecret(TEST_SECRET, "proof-of-work"), now: 0 }).valid).toBe(true);
  expect((await createTestSolution(server)).challenge.expiresAt).toBeGreaterThan(Date.now());
});
