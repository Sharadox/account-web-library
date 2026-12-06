import { expect, test } from "vitest";
import { describePenalty } from "@sharadox/account-web-library/penalty-description";

test("a Rule's Penalty in words: no Ban, a Ban in days or hours, a permanent Ban", () => {
  expect(describePenalty(null, "en")).toBe("No Ban");
  expect(describePenalty({ seconds: null }, "en")).toBe("Permanent Ban");
  expect(describePenalty({ seconds: 7 * 86_400 }, "en")).toBe("Ban for 7 days");
  expect(describePenalty({ seconds: 86_400 }, "pt")).toBe("Suspensão de 1 dia");
  expect(describePenalty({ seconds: 3_600 }, "en")).toBe("Ban for 1 hour");
  expect(describePenalty({ seconds: 90_000 }, "pt")).toBe("Suspensão de 25 horas");
  expect(describePenalty({ seconds: 60 }, "en")).toBe("Ban for 1 hour");
});
