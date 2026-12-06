import { expect, test } from "vitest";
import { describePunishments } from "@sharadox/account-web-library/punishment-description";

test("a Rule's Punishments in words: none, a Ban in days or hours, a permanent Ban", () => {
  expect(describePunishments([], "en")).toBe("No Punishment");
  expect(describePunishments([], "pt")).toBe("Sem Punição");
  expect(describePunishments([{ type: "ban", seconds: null }], "en")).toBe("Permanent Ban");
  expect(describePunishments([{ type: "ban", seconds: 7 * 86_400 }], "en")).toBe("Ban for 7 days");
  expect(describePunishments([{ type: "ban", seconds: 86_400 }], "pt")).toBe("Suspensão de 1 dia");
  expect(describePunishments([{ type: "ban", seconds: 3_600 }], "en")).toBe("Ban for 1 hour");
  expect(describePunishments([{ type: "ban", seconds: 90_000 }], "pt")).toBe("Suspensão de 25 horas");
  expect(describePunishments([{ type: "ban", seconds: 60 }], "en")).toBe("Ban for 1 hour");
  expect(
    describePunishments(
      [
        { type: "ban", seconds: null },
        { type: "ban", seconds: 60 },
      ],
      "en",
    ),
  ).toBe("Permanent Ban · Ban for 1 hour");
});
